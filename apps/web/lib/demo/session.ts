import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { computePrice } from "@kours/pricing";
import { canTransitionRide } from "@kours/ride-fsm";
import {
  demoRoute,
  isActiveRide,
  isAssignedRide,
  type DemoAction,
  type DemoQuote,
  type DemoRide,
  type DemoRideStatus,
  type DemoSnapshot,
} from "./model";

interface StoredRide extends DemoRide { pin: string; }

interface DemoState {
  revision: number;
  nextRide: number;
  bookingsPaused: boolean;
  driverOnline: boolean;
  documentsApproved: boolean;
  quotes: DemoQuote[];
  rides: StoredRide[];
}

const demoPricing = {
  baseFareCents: 600,
  perKmCents: 280,
  perMinCents: 30,
  minFareCents: 700,
  commissionRate: 0.175,
  bookingFeeHTCents: 40,
  maxSurge: 1,
  driverMinNetFareCents: 900,
  driverMinNetPerKmCents: 100,
  driverMinNetPerMinCents: 0,
  transportVatRate: 0.1,
  platformVatRate: 0.2,
};

function seed(revision = 0): DemoState {
  return {
    revision, nextRide: 1042, bookingsPaused: false, driverOnline: true,
    documentsApproved: false, quotes: [], rides: [],
  };
}

export class DemoError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export function demoEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.KOURS_DEMO === "1";
}

function transition(ride: StoredRide, status: DemoRideStatus, now: number) {
  if (!canTransitionRide(ride.status, status)) {
    throw new DemoError("Cette action n’est plus disponible pour la course.");
  }

  ride.status = status;
  ride.events.push({ status, at: now });
}

function expireOffers(state: DemoState, now: number) {
  const searching = state.rides.find((ride) => ride.status === "SEARCHING");
  if (searching && searching.offerExpiresAt <= now) {
    transition(searching, "NO_DRIVER_FOUND", now);
    searching.authorization = "released";
    state.revision++;
  }
}

function update(state: DemoState, command: DemoAction, now: number): DemoState {
  const latest = state.rides[0];

  switch (command.action) {
    case "reset":
      return seed(state.revision + 1);
    case "quote": {
      if (latest && isActiveRide(latest)) throw new DemoError("Une course est déjà en cours.");
      if (command.pickup === command.dropoff) {
        throw new DemoError("Choisissez deux adresses différentes.", 400);
      }

      const route = demoRoute(command.pickup, command.dropoff);
      const price = computePrice(demoPricing, route.distanceKm, route.durationMin);
      const quote: DemoQuote = {
        ...route, id: randomUUID(), expiresAt: now + 5 * 60_000,
        fareCents: price.clientTotalTTCCents, earningsCents: price.driverNetEarningsCents,
      };
      state.quotes = [quote, ...state.quotes.filter((item) => item.expiresAt > now)].slice(0, 20);
      return state;
    }
    case "book": {
      if (state.rides.some((ride) => ride.quoteId === command.quoteId)) return state;
      if (state.bookingsPaused) throw new DemoError("Les réservations sont en pause.");
      if (latest && isActiveRide(latest)) throw new DemoError("Une course est déjà en cours.");

      const quote = state.quotes.find((item) => item.id === command.quoteId && item.expiresAt > now);
      if (!quote) throw new DemoError("Le devis a expiré. Demandez un nouveau tarif.");

      const { id: quoteId, expiresAt: _expiresAt, ...routeAndPrice } = quote;
      const ride: StoredRide = {
        ...routeAndPrice, quoteId,
        id: `KRS-${state.nextRide++}`,
        status: "PREAUTH_PENDING",
        authorization: "held",
        pin: String(randomInt(1000, 10000)),
        bookedAt: now, offerExpiresAt: now + 90_000,
        events: [{ status: "PREAUTH_PENDING", at: now }],
      };

      transition(ride, "SEARCHING", now);
      state.quotes = [];
      state.rides.unshift(ride);
      return state;
    }
    case "driverOnline":
      state.driverOnline = command.online;
      return state;
    case "setBookingsPaused":
      state.bookingsPaused = command.paused;
      return state;
    case "approveDocuments":
      state.documentsApproved = true;
      return state;
  }

  if (!latest || latest.id !== command.rideId) throw new DemoError("Cette course n’est plus active.");
  const status = latest.status;

  switch (command.action) {
    case "accept":
      if (!state.driverOnline) throw new DemoError("Passez en ligne pour accepter cette course.");
      transition(latest, "ACCEPTED", now);
      latest.assignedAt = now;
      break;
    case "decline":
      if (!state.driverOnline) throw new DemoError("Cette offre n’est plus disponible.");
      transition(latest, "NO_DRIVER_FOUND", now);
      latest.authorization = "released";
      break;
    case "depart":
      transition(latest, "DRIVER_EN_ROUTE", now);
      break;
    case "arrive":
      transition(latest, "DRIVER_ARRIVED", now);
      break;
    case "start":
      if (status !== "DRIVER_ARRIVED" || latest.pin !== command.pin) {
        throw new DemoError("Vérifiez le code de prise en charge.", 400);
      }
      transition(latest, "IN_PROGRESS", now);
      break;
    case "finish":
      transition(latest, "COMPLETED", now);
      latest.authorization = "captured";
      transition(latest, "PAID", now);
      break;
    case "cancelRider":
      transition(latest, "CANCELLED_BY_PASSENGER", now);
      latest.authorization = "released";
      break;
    case "cancelOps":
      transition(latest, status === "SEARCHING" ? "NO_DRIVER_FOUND" : "CANCELLED_BY_ADMIN", now);
      latest.authorization = "released";
      break;
  }
  return state;
}

let database: DatabaseSync | undefined;

function getDatabase() {
  if (database) return database;
  const directory = resolve(process.cwd(), ".kours-demo");
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(resolve(directory, "session.sqlite"));
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
  db.exec("CREATE TABLE IF NOT EXISTS demo_session (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)");
  db.prepare("INSERT OR IGNORE INTO demo_session (id, payload) VALUES (1, ?)").run(JSON.stringify(seed()));
  database = db;
  return database;
}

export function demoSnapshot(command?: DemoAction): DemoSnapshot {
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("SELECT payload FROM demo_session WHERE id = 1").get() as { payload: string };
    const now = Date.now();
    let state = JSON.parse(row.payload) as DemoState;
    const originalRevision = state.revision;
    expireOffers(state, now);

    if (command) {
      state = update(state, command, now);
      state.revision++;
    }

    if (state.revision !== originalRevision) {
      db.prepare("UPDATE demo_session SET payload = ? WHERE id = 1").run(JSON.stringify(state));
    }
    db.exec("COMMIT");

    const latest = state.rides[0];
    return {
      revision: state.revision,
      bookingsPaused: state.bookingsPaused,
      driverOnline: state.driverOnline,
      documentsApproved: state.documentsApproved,
      quote: state.quotes.find((quote) => quote.expiresAt > now) ?? null,
      riderPin: latest && isAssignedRide(latest) && latest.status !== "IN_PROGRESS" ? latest.pin : null,
      rides: state.rides.map(({ pin: _pin, ...ride }) => ride),
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
