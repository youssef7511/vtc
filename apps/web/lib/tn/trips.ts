import { Prisma, type RideStatus, type VtcAccount } from "@prisma/client";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { canTransitionRide } from "@kours/ride-fsm";
import { db, RequestError } from "./http";
import { active, assigned, commissionBpsByClass, distanceKm, driverLocationTtlMs, inPilot, openRideStatuses, paymentModes, vehicleClasses,
  type BookingProof, type LiveTrip, type PaymentMode, type Workspace } from "./model";
import { pickupDepartment } from "./pilot-geography";
import { inactivityPolicyEnabled, recordActivity, suspended, sweepInactivity } from "./inactivity";
import { expireTrips } from "./maintenance";
import { accountTarget, operatorTarget, publishLiveUpdates, publishMaintenance, type LiveTarget } from "./live";
import { canRecordFare, commissionInCents, fareRecordedAction, maxFareCents, splitTransportVat, type FareRevision } from "./revenue-model";

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const stop = point.extend({ name: z.string().trim().min(2).max(140) });
const tripId = z.string().uuid();
export const recordFareSchema = z.object({
  action: z.literal("recordFare"),
  tripId,
  amountCents: z.number().int().min(0).max(maxFareCents),
  version: z.number().int().min(0).max(maxFareCents),
  method: z.enum(paymentModes).optional(),
});
export const commandSchema = z.union([
  z.object({ action: z.literal("request"), requestId: z.string().uuid(), pickup: stop, dropoff: stop,
    method: z.enum(paymentModes).default("CASH"), vehicleClass: z.enum(vehicleClasses).default("CLASSIC") }),
  z.object({ action: z.literal("online"), online: z.boolean() }),
  z.object({ action: z.literal("activity") }),
  z.object({ action: z.literal("paymentPreferences"), methods: z.array(z.enum(paymentModes)).max(3) }),
  point.extend({ action: z.literal("location"), accuracy: z.number().nonnegative().max(5000), capturedAt: z.number().int().nonnegative() }),
  z.object({ action: z.literal("clearLocation") }),
  z.object({ action: z.literal("setPaused"), paused: z.boolean() }),
  z.object({ action: z.literal("setPassengerLocation"), enabled: z.boolean() }),
  z.object({ action: z.literal("approve"), accountId: z.string().uuid() }),
  z.object({ action: z.literal("setVehicleClass"), accountId: z.string().uuid(), vehicleClass: z.enum(vehicleClasses) }),
  z.object({ action: z.literal("liftSuspension"), accountId: z.string().uuid() }),
  z.object({ action: z.literal("readContact"), contactId: z.string().uuid() }),
  recordFareSchema,
  z.object({ action: z.enum(["accept", "decline", "depart", "arrive", "complete", "cancel", "renewPin"]), tripId }),
  z.object({ action: z.literal("start"), tripId, pin: z.string().regex(/^\d{4}$/) }),
]);
type Command = z.infer<typeof commandSchema>;
type Tx = Prisma.TransactionClient;
const busyStates: RideStatus[] = ["ACCEPTED", "DRIVER_EN_ROUTE", "DRIVER_ARRIVED", "IN_PROGRESS"];
const openStates = openRideStatuses;
const locationTtl = driverLocationTtlMs;
const driverLocationEnabled = process.env.KOURS_DRIVER_LOCATION_ENABLED === "1";
const driverProjection = {
  id: true, name: true, vehicle: true, plate: true, latitude: true, longitude: true, accuracyM: true, locationAt: true,
} as const;
const include = {
  driver: { select: driverProjection },
  rider: { select: { name: true } },
  payment: { select: { method: true, status: true, amountCents: true, amountHtCents: true, vatCents: true, commissionBps: true } },
  events: { orderBy: { createdAt: "asc" as const }, select: { action: true, createdAt: true } },
} as const;
type LoadedTrip = Prisma.VtcTripGetPayload<{ include: typeof include }>;

async function maintain(now: Date) {
  const changes = await db.$transaction(async (tx) => {
    return { expired: await expireTrips(tx, now), suspended: await sweepInactivity(tx, now) };
  });
  await publishMaintenance(changes.expired, changes.suspended);
}

function notifyTrip(targets: Set<LiveTarget>, trip: { riderId: string; operatorId: string; driverId?: string | null }, offersChanged = false) {
  targets.add("admins").add(accountTarget(trip.riderId)).add(operatorTarget(trip.operatorId));
  if (trip.driverId) targets.add(accountTarget(trip.driverId));
  if (offersChanged) targets.add("drivers");
}

function presentTrip(trip: LoadedTrip, account: VtcAccount, now: number, offer = false): LiveTrip {
  const driver = trip.driver;
  const fresh = driverLocationEnabled && assigned(trip.status) && driver?.locationAt && now - driver.locationAt.getTime() <= locationTtl;
  const proof = trip.bookingProof as unknown as BookingProof;
  const pickup = { lat: trip.pickupLat, lng: trip.pickupLng, name: trip.pickup };
  const dropoff = { lat: trip.dropoffLat, lng: trip.dropoffLng, name: trip.dropoff };
  return {
    id: trip.id, status: trip.status, vehicleClass: trip.vehicleClass,
    pickup: offer ? offerZone(pickup, "Zone de départ") : pickup,
    dropoff: offer ? offerZone(dropoff, "Zone d’arrivée") : dropoff,
    createdAt: trip.createdAt.toISOString(), expiresAt: trip.expiresAt.toISOString(),
    pin: account.id === trip.riderId && assigned(trip.status) && trip.status !== "IN_PROGRESS" ? trip.pin : undefined,
    rider: offer ? undefined : trip.rider.name,
    operatorName: proof.operatorName,
    bookingProof: !offer && (trip.driverId === account.id || account.role === "ADMIN" ||
      (account.role === "OPERATOR" && trip.operatorId === account.operatorId)) ? proof : undefined,
    payment: trip.payment ? {
      ...trip.payment, commissionBps: account.role === "PASSENGER" ? undefined : trip.payment.commissionBps,
    } : undefined,
    driver: driver ? {
      name: driver.name, vehicle: driver.vehicle, plate: driver.plate,
      position: fresh && driver.latitude !== null && driver.longitude !== null && driver.accuracyM !== null
        ? { lat: driver.latitude, lng: driver.longitude, accuracy: driver.accuracyM, capturedAt: driver.locationAt!.toISOString() }
        : null,
    } : undefined,
    events: offer ? [] : trip.events.map((event) => ({ action: event.action, at: event.createdAt.toISOString() })),
  };
}

function offerZone({ lat, lng }: { lat: number; lng: number }, name: string) {
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100, name };
}

function eligible(account: VtcAccount, now: number, method?: PaymentMode) {
  return !!account.operatorId && account.online && !!account.approvedAt && !suspended(account, new Date(now)) &&
    account.acceptedPayments.length > 0 && (!method || account.acceptedPayments.includes(method));
}

export async function workspace(account: VtcAccount): Promise<Workspace> {
  const now = Date.now();
  await maintain(new Date(now));
  if (account.role === "DRIVER") account = await db.vtcAccount.findUniqueOrThrow({ where: { id: account.id } });
  const where = account.role === "PASSENGER" ? { riderId: account.id }
    : account.role === "DRIVER" ? { driverId: account.id }
      : account.role === "OPERATOR" ? { operatorId: account.operatorId ?? "" } : {};
  const [settings, open, history, drivers, contacts, operator] = await Promise.all([
    db.vtcSettings.findUniqueOrThrow({ where: { id: 1 } }),
    db.vtcTrip.findMany({ where: { ...where, status: { in: openStates } }, include, orderBy: { createdAt: "desc" }, take: 50 }),
    db.vtcTrip.findMany({ where: { ...where, status: { notIn: openStates } }, include, orderBy: { createdAt: "desc" }, take: 30 }),
    account.role === "ADMIN" || account.role === "OPERATOR" ? db.vtcAccount.findMany({
      where: { role: "DRIVER", disabledAt: null, ...(account.role === "OPERATOR" ? { operatorId: account.operatorId ?? "" } : {}) },
      orderBy: [{ approvedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 100,
      select: { id: true, name: true, vehicle: true, plate: true, vehicleClass: true, permitRef: true, approvedAt: true, online: true, inactivitySuspendedUntil: true },
    }) : [],
    account.role === "ADMIN" ? db.vtcContact.findMany({
      orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 30,
    }) : [],
    account.operatorId ? db.vtcOperator.findUnique({ where: { id: account.operatorId }, select: { name: true, enabled: true } }) : null,
  ]);
  const candidates = account.role === "DRIVER" && operator?.enabled && eligible(account, now) && !open.length
    ? await db.vtcTrip.findMany({
      where: { status: "SEARCHING", operatorId: account.operatorId!, vehicleClass: account.vehicleClass, expiresAt: { gt: new Date(now) }, declines: { none: { driverId: account.id } },
        OR: [{ payment: null }, { payment: { method: { in: account.acceptedPayments } } }] },
      include, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 15,
    }) : [];
  return {
    account: { id: account.id, name: account.name, role: account.role, approved: !!account.approvedAt,
      operatorName: operator?.name,
      online: account.online, locationAt: driverLocationEnabled ? account.locationAt?.toISOString() ?? null : null, vehicleClass: account.vehicleClass,
      acceptedPayments: account.acceptedPayments, inactivityPolicy: inactivityPolicyEnabled(),
      suspendedUntil: suspended(account, new Date(now)) ? account.inactivitySuspendedUntil!.toISOString() : null },
    paused: settings.paused,
    passengerLocationEnabled: settings.passengerLocationEnabled,
    driverLocationEnabled,
    trips: [...open, ...history].map((trip) => presentTrip(trip, account, now)),
    offers: candidates.map((trip) => presentTrip(trip, account, now, true)),
    drivers: drivers.map((driver) => ({
      id: driver.id, name: driver.name, vehicle: driver.vehicle, plate: driver.plate, permit: driver.permitRef,
      vehicleClass: driver.vehicleClass,
      approved: !!driver.approvedAt, online: driver.online && !!driver.approvedAt && !suspended(driver, new Date(now)),
      suspendedUntil: suspended(driver, new Date(now)) ? driver.inactivitySuspendedUntil!.toISOString() : null,
    })),
    contacts: contacts.map((contact) => ({ ...contact, createdAt: contact.createdAt.toISOString(), readAt: contact.readAt?.toISOString() ?? null })),
  };
}

function role(account: VtcAccount, expected: VtcAccount["role"]) {
  if (account.role !== expected) throw new RequestError(403, "Action non autorisée pour votre compte.");
}

function canOperate(account: VtcAccount, operatorId: string) {
  return account.role === "ADMIN" || (account.role === "OPERATOR" && account.operatorId === operatorId);
}

function lockTrip(tx: Tx, tripId: string) {
  return tx.$queryRaw`SELECT id FROM "VtcTrip" WHERE id = ${tripId} FOR NO KEY UPDATE`;
}

async function audit(tx: Tx, account: VtcAccount, action: string, tripId?: string, detail?: string) {
  await tx.vtcEvent.create({ data: { actorId: account.id, tripId, action, detail } });
}

async function transition(
  tx: Tx, account: VtcAccount, targets: Set<LiveTarget>,
  trip: { id: string; status: RideStatus; riderId: string; driverId: string | null; operatorId: string },
  status: RideStatus, changes?: { driverId?: string; completedAt?: Date },
) {
  if (!canTransitionRide(trip.status, status) && !(trip.status === "SEARCHING" && status === "CANCELLED_BY_ADMIN")) {
    throw new RequestError(409, "Cette action ne correspond plus à l’état de la course.");
  }
  await tx.vtcTrip.update({ where: { id: trip.id }, data: { status, ...changes } });
  await audit(tx, account, status, trip.id);
  notifyTrip(targets, { riderId: trip.riderId, operatorId: trip.operatorId, driverId: changes?.driverId ?? trip.driverId }, trip.status === "SEARCHING");
}

async function apply(tx: Tx, account: VtcAccount, command: Command, now: Date, targets: Set<LiveTarget>): Promise<RequestError | null> {
  switch (command.action) {
    case "activity":
      role(account, "DRIVER");
      await recordActivity(tx, account, now);
      return null;
    case "paymentPreferences":
      role(account, "DRIVER");
      await tx.vtcAccount.update({ where: { id: account.id }, data: { acceptedPayments: [...new Set(command.methods)] } });
      await audit(tx, account, "DRIVER_PAYMENT_PREFERENCES");
      targets.add("admins").add(accountTarget(account.id));
      return null;
    case "request": {
      role(account, "PASSENGER");
      if (process.env.KOURS_VTC_TEST_MODE !== "1") throw new RequestError(503, "Les réservations de test sont désactivées.");
      if (await tx.vtcTrip.findUnique({ where: { riderId_requestId: { riderId: account.id, requestId: command.requestId } }, select: { id: true } })) return null;
      if ((await tx.vtcSettings.findUniqueOrThrow({ where: { id: 1 } })).paused) throw new RequestError(409, "Les réservations sont en pause.");
      const department = pickupDepartment(command.pickup);
      if (!department || !inPilot(command.dropoff)) throw new RequestError(400, "Choisissez deux points en Île-de-France.");
      if (!account.phone) throw new RequestError(400, "Votre téléphone est requis pour le justificatif de réservation.");
      const territory = await tx.vtcTerritory.findUnique({ where: { code: department }, include: { operator: true } });
      if (!territory?.operator.enabled) throw new RequestError(409, "Aucun exploitant ne dessert ce point de départ.");
      if (distanceKm(command.pickup, command.dropoff) < 0.05) throw new RequestError(400, "Éloignez le départ de la destination.");
      if (await tx.vtcTrip.findFirst({ where: { riderId: account.id, status: { in: openStates } }, select: { id: true } })) {
        throw new RequestError(409, "Vous avez déjà une demande en cours.");
      }
      const { pickup, dropoff } = command;
      const operator = territory.operator;
      const bookingProof: BookingProof = {
        operatorName: operator.name, siren: operator.siren, revtcRef: operator.revtcRef, contact: operator.contact,
        passengerName: account.name, passengerPhone: account.phone, bookedAt: now.toISOString(),
        pickupAt: now.toISOString(), pickup: pickup.name,
      };
      const trip = await tx.vtcTrip.create({ data: {
        riderId: account.id, requestId: command.requestId, vehicleClass: command.vehicleClass,
        operatorId: operator.id, pickupDepartment: department, bookingProof: { ...bookingProof }, sellerVatRegime: operator.vatRegime,
        pickup: pickup.name, pickupLat: pickup.lat, pickupLng: pickup.lng,
        dropoff: dropoff.name, dropoffLat: dropoff.lat, dropoffLng: dropoff.lng,
        pin: String(randomInt(1000, 10_000)), expiresAt: new Date(now.getTime() + 180_000),
        payment: { create: { method: command.method, commissionBps: commissionBpsByClass[command.vehicleClass] } },
      }, select: { id: true } });
      await audit(tx, account, "SEARCHING", trip.id);
      notifyTrip(targets, { riderId: account.id, operatorId: operator.id }, true);
      return null;
    }
    case "setPaused":
      role(account, "ADMIN");
      await tx.vtcSettings.update({ where: { id: 1 }, data: { paused: command.paused } });
      await audit(tx, account, command.paused ? "PAUSE_BOOKING" : "RESUME_BOOKING");
      targets.add("everyone");
      return null;
    case "setPassengerLocation": {
      role(account, "ADMIN");
      const updated = await tx.vtcSettings.updateMany({
        where: { id: 1, passengerLocationEnabled: { not: command.enabled } },
        data: { passengerLocationEnabled: command.enabled },
      });
      if (updated.count) {
        await audit(tx, account, command.enabled ? "PASSENGER_LOCATION_ENABLED" : "PASSENGER_LOCATION_DISABLED");
        targets.add("everyone");
      }
      return null;
    }
    case "approve": {
      role(account, "ADMIN");
      const updated = await tx.vtcAccount.updateMany({
        where: { id: command.accountId, role: "DRIVER", approvedAt: null, disabledAt: null, permitRef: { not: null } },
        data: { approvedAt: now, lastDriverActivityAt: now },
      });
      if (updated.count) {
        await audit(tx, account, "APPROVE_DRIVER", undefined, command.accountId);
        targets.add("admins").add(accountTarget(command.accountId));
      }
      return null;
    }
    case "setVehicleClass": {
      role(account, "ADMIN");
      const updated = await tx.vtcAccount.updateMany({
        where: { id: command.accountId, role: "DRIVER", disabledAt: null, vehicleClass: { not: command.vehicleClass } },
        data: { vehicleClass: command.vehicleClass },
      });
      if (updated.count) {
        await audit(tx, account, "DRIVER_VEHICLE_CLASS_CHANGED", undefined, command.accountId);
        targets.add("admins").add(accountTarget(command.accountId));
      }
      return null;
    }
    case "liftSuspension": {
      role(account, "ADMIN");
      const updated = await tx.vtcAccount.updateMany({
        where: { id: command.accountId, role: "DRIVER", inactivitySuspendedUntil: { gt: now } },
        data: { inactivitySuspendedUntil: null, lastDriverActivityAt: now },
      });
      if (updated.count) {
        await audit(tx, account, "DRIVER_SUSPENSION_LIFTED", undefined, command.accountId);
        targets.add("admins").add(accountTarget(command.accountId));
      }
      return null;
    }
    case "readContact":
      role(account, "ADMIN");
      if ((await tx.vtcContact.updateMany({ where: { id: command.contactId, readAt: null }, data: { readAt: now } })).count) {
        targets.add("admins");
      }
      return null;
    case "recordFare": {
      if (account.role !== "ADMIN" && account.role !== "OPERATOR") throw new RequestError(403, "Action réservée aux opérations.");
      if (process.env.KOURS_VTC_TEST_MODE !== "1") throw new RequestError(403, "La saisie de tarifs de test est désactivée.");
      await lockTrip(tx, command.tripId);
      const trip = await tx.vtcTrip.findUnique({
        where: { id: command.tripId },
        select: { status: true, riderId: true, driverId: true, operatorId: true, sellerVatRegime: true, vehicleClass: true, payment: true },
      });
      if (!trip || !canOperate(account, trip.operatorId)) throw new RequestError(404, "Course introuvable.");
      if (trip.status !== "COMPLETED" || !trip.driverId) {
        throw new RequestError(409, "Le montant peut être saisi pour une course terminée avec un chauffeur.");
      }
      const payment = trip.payment;
      if (!canRecordFare(payment)) {
        throw new RequestError(409, "Le montant de ce paiement est verrouillé.");
      }
      const method = payment?.method ?? command.method;
      if (!method) throw new RequestError(400, "Indiquez le moyen de paiement de cette course.");
      if (command.method && command.method !== method) throw new RequestError(409, "Le moyen de paiement a déjà été enregistré.");
      const commissionBps = payment?.commissionBps ?? commissionBpsByClass[trip.vehicleClass];
      const amountCents = command.amountCents;
      const commissionCents = commissionInCents(amountCents, commissionBps);
      if (payment?.amountCents === amountCents && payment.commissionCents === commissionCents) return null;
      if ((payment?.fareVersion ?? 0) !== command.version) {
        throw new RequestError(409, "Ce montant a été modifié. Actualisez le rapport avant de réessayer.");
      }
      const values = { status: fareRecordedAction, amountCents, commissionBps, commissionCents, ...splitTransportVat(amountCents, trip.sellerVatRegime) };
      await tx.vtcPayment.upsert({
        where: { tripId: command.tripId },
        update: { ...values, fareVersion: { increment: 1 } },
        create: { ...values, tripId: command.tripId, method, fareVersion: 1 },
      });
      const details: FareRevision = { amountCents, previousAmountCents: payment?.amountCents ?? null, commissionBps, commissionCents };
      await audit(tx, account, fareRecordedAction, command.tripId, JSON.stringify(details));
      notifyTrip(targets, trip);
      return null;
    }
    case "online":
      role(account, "DRIVER");
      if (!account.approvedAt) throw new RequestError(403, "Votre dossier chauffeur est en cours de vérification.");
      if (command.online && (!account.operatorId || !await tx.vtcOperator.findFirst({ where: { id: account.operatorId, enabled: true } }))) {
        throw new RequestError(403, "Un exploitant actif doit être associé à votre compte.");
      }
      if (command.online && suspended(account, now)) throw new RequestError(403, "Votre disponibilité est suspendue pour inactivité.");
      if (command.online && !account.acceptedPayments.length) throw new RequestError(400, "Choisissez au moins un moyen de paiement.");
      if (!command.online && await tx.vtcTrip.findFirst({ where: { driverId: account.id, status: { in: busyStates } }, select: { id: true } })) {
        throw new RequestError(409, "Terminez la course avant de passer hors ligne.");
      }
      await tx.vtcAccount.update({ where: { id: account.id }, data: {
        online: command.online, ...(command.online ? {} : { latitude: null, longitude: null, accuracyM: null, locationAt: null }),
      } });
      await audit(tx, account, command.online ? "DRIVER_ONLINE" : "DRIVER_OFFLINE");
      targets.add("admins").add(accountTarget(account.id));
      if (account.operatorId) targets.add(operatorTarget(account.operatorId));
      return null;
    case "clearLocation":
    case "location": {
      role(account, "DRIVER");
      if (command.action === "clearLocation") {
        if (!account.locationAt) return null;
        await tx.vtcAccount.update({ where: { id: account.id }, data: {
          latitude: null, longitude: null, accuracyM: null, locationAt: null,
        } });
      } else {
        if (!driverLocationEnabled) throw new RequestError(403, "Le partage de position chauffeur est désactivé pour le pilote.");
        if (!account.approvedAt || !account.online || suspended(account, now)) throw new RequestError(403, "Passez en ligne pour partager votre position.");
        const age = now.getTime() - command.capturedAt;
        if (age > locationTtl || age < -10_000 || command.accuracy > 250) throw new RequestError(400, "Position trop ancienne ou imprécise.");
        if (account.locationAt && command.capturedAt - account.locationAt.getTime() < 3500) return null;
        await tx.vtcAccount.update({ where: { id: account.id }, data: {
          latitude: command.lat, longitude: command.lng, accuracyM: command.accuracy, locationAt: new Date(Math.min(command.capturedAt, now.getTime())),
        } });
      }
      const trip = await tx.vtcTrip.findFirst({
        where: { driverId: account.id, status: { in: busyStates } }, select: { riderId: true },
      });
      targets.add("admins");
      if (command.action === "clearLocation" || !account.locationAt || now.getTime() - account.locationAt.getTime() > locationTtl) targets.add(accountTarget(account.id));
      if (trip) targets.add(accountTarget(trip.riderId));
      return null;
    }
  }

  await lockTrip(tx, command.tripId);
  const trip = await tx.vtcTrip.findUnique({ where: { id: command.tripId }, include: { payment: { select: { method: true } } } });
  if (!trip) throw new RequestError(404, "Course introuvable.");
  if (command.action === "accept" || command.action === "decline") {
    role(account, "DRIVER");
    const offerAt = Date.now();
    if (trip.operatorId !== account.operatorId || trip.status !== "SEARCHING" || trip.expiresAt.getTime() <= offerAt || trip.vehicleClass !== account.vehicleClass ||
      !await tx.vtcOperator.findFirst({ where: { id: trip.operatorId, enabled: true } }) ||
      !eligible(account, offerAt, trip.payment?.method)) {
      throw new RequestError(409, "Cette offre n’est plus disponible.");
    }
    if (await tx.vtcTrip.findFirst({ where: { driverId: account.id, status: { in: busyStates } }, select: { id: true } })) {
      throw new RequestError(409, "Vous avez déjà une course en cours.");
    }
    if (command.action === "decline") {
      await tx.vtcDecline.upsert({
        where: { tripId_driverId: { tripId: trip.id, driverId: account.id } },
        create: { tripId: trip.id, driverId: account.id }, update: {},
      });
      targets.add(accountTarget(account.id));
    } else {
      if (await tx.vtcDecline.findUnique({ where: { tripId_driverId: { tripId: trip.id, driverId: account.id } } })) {
        throw new RequestError(409, "Vous avez déjà refusé cette offre.");
      }
      await transition(tx, account, targets, trip, "ACCEPTED", { driverId: account.id });
    }
    return null;
  }
  if (command.action === "cancel") {
    if (canOperate(account, trip.operatorId) && active(trip.status)) await transition(tx, account, targets, trip, "CANCELLED_BY_ADMIN");
    else if (trip.riderId === account.id && active(trip.status)) await transition(tx, account, targets, trip, "CANCELLED_BY_PASSENGER");
    else if (trip.driverId === account.id && trip.status === "DRIVER_ARRIVED") await transition(tx, account, targets, trip, "CANCELLED_BY_DRIVER");
    else throw new RequestError(404, "Course introuvable ou annulation indisponible.");
    return null;
  }
  if (command.action === "renewPin") {
    if (!canOperate(account, trip.operatorId)) throw new RequestError(404, "Course introuvable.");
    if (trip.status !== "DRIVER_ARRIVED") throw new RequestError(409, "Le chauffeur doit être arrivé.");
    await tx.vtcTrip.update({ where: { id: trip.id }, data: { pin: String(randomInt(1000, 10_000)), pinAttempts: 0 } });
    await audit(tx, account, "PIN_RENEWED", trip.id);
    notifyTrip(targets, trip);
    return null;
  }
  if (trip.driverId !== account.id) throw new RequestError(404, "Course introuvable.");
  if (command.action === "start") {
    if (trip.status !== "DRIVER_ARRIVED") throw new RequestError(409, "Signalez votre arrivée avant de commencer.");
    if (trip.pinAttempts >= 5) throw new RequestError(429, "Code bloqué. Contactez les opérations.");
    if (command.pin !== trip.pin) {
      await tx.vtcTrip.update({ where: { id: trip.id }, data: { pinAttempts: { increment: 1 } } });
      return new RequestError(400, "Code de prise en charge incorrect.");
    }
    await transition(tx, account, targets, trip, "IN_PROGRESS");
    return null;
  }
  const next = { depart: "DRIVER_EN_ROUTE", arrive: "DRIVER_ARRIVED", complete: "COMPLETED" } as const;
  await transition(tx, account, targets, trip, next[command.action], { completedAt: command.action === "complete" ? now : undefined });
  return null;
}

export async function runCommand(accountId: string, command: Command) {
  // Commit expiration independently so a rejected command cannot restore an expired offer.
  if (command.action !== "location") await maintain(new Date());
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const { result, targets } = await db.$transaction(async (tx) => {
        // Serialize actions for one rider or driver before locking any affected trip.
        await tx.$queryRaw`SELECT id FROM "VtcAccount" WHERE id = ${accountId} AND role <> 'ADMIN' FOR NO KEY UPDATE`;
        const account = await tx.vtcAccount.findUnique({ where: { id: accountId } });
        if (!account || account.disabledAt) throw new RequestError(401, "Session invalide.");
        const now = new Date();
        const targets = new Set<LiveTarget>();
        const result = await apply(tx, account, command, now, targets);
        if (!result && command.action !== "location" && command.action !== "activity") await recordActivity(tx, account, now);
        return { result, targets };
      }, { isolationLevel: "ReadCommitted" });
      if (result) throw result;
      await publishLiveUpdates(targets);
      return;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") continue;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        if (command.action === "request" && await db.vtcTrip.findUnique({
          where: { riderId_requestId: { riderId: accountId, requestId: command.requestId } }, select: { id: true },
        })) return;
        throw new RequestError(409, "Une course est déjà active.");
      }
      throw error;
    }
  }
  throw new RequestError(409, "Une autre action vient de modifier la course. Réessayez.");
}
