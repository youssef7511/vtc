import type { RideStatus } from "@prisma/client";

export type Coordinate = [longitude: number, latitude: number];

export const places = {
  republique: { name: "Place de la République", area: "Paris 3e", coordinate: [2.3639, 48.8675] },
  bastille: { name: "Place de la Bastille", area: "Paris 11e", coordinate: [2.3693, 48.8531] },
  chatelet: { name: "Place du Châtelet", area: "Paris 1er", coordinate: [2.3471, 48.8575] },
  opera: { name: "Place de l’Opéra", area: "Paris 9e", coordinate: [2.3319, 48.8708] },
  gare: { name: "Gare de Lyon", area: "Paris 12e", coordinate: [2.3732, 48.8448] },
} satisfies Record<string, { name: string; area: string; coordinate: Coordinate }>;

export type PlaceId = keyof typeof places;
export type DemoView = "passager" | "chauffeur" | "operations";

export const driver = {
  name: "Nadia B.",
  vehicle: "Toyota Corolla",
  plate: "KA-482-RS",
  rating: "4,98",
};

export const passenger = "Camille M.";

export interface DemoRoute {
  pickup: PlaceId;
  dropoff: PlaceId;
  distanceKm: number;
  durationMin: number;
  line: Coordinate[];
}

const parisRoute: Coordinate[] = [
  places.republique.coordinate,
  [2.3648, 48.8654],
  [2.3659, 48.8632],
  [2.3664, 48.8617],
  [2.3678, 48.859],
  [2.3682, 48.8564],
  places.bastille.coordinate,
];

export function demoRoute(pickup: PlaceId, dropoff: PlaceId): DemoRoute {
  if (pickup === "republique" && dropoff === "bastille") {
    return { pickup, dropoff, distanceKm: 2.4, durationMin: 12, line: parisRoute };
  }

  if (pickup === "bastille" && dropoff === "republique") {
    return { pickup, dropoff, distanceKm: 2.4, durationMin: 12, line: [...parisRoute].reverse() };
  }

  const start = places[pickup].coordinate;
  const end = places[dropoff].coordinate;
  const distanceKm = Math.max(0.5, Math.round(Math.hypot((end[0] - start[0]) * 73, (end[1] - start[1]) * 111) * 13) / 10);
  const turn: Coordinate = [start[0] + (end[0] - start[0]) * 0.72, start[1] + (end[1] - start[1]) * 0.3];
  return { pickup, dropoff, distanceKm, durationMin: Math.ceil(distanceKm * 4 + 2), line: [start, turn, end] };
}

export type DemoRideStatus = Extract<RideStatus,
  "PREAUTH_PENDING" | "SEARCHING" | "NO_DRIVER_FOUND" | "ACCEPTED" | "DRIVER_EN_ROUTE" |
  "DRIVER_ARRIVED" | "IN_PROGRESS" | "COMPLETED" | "PAID" |
  "CANCELLED_BY_PASSENGER" | "CANCELLED_BY_DRIVER" | "CANCELLED_BY_ADMIN"
>;

export const rideStatus: Record<DemoRideStatus, string> = {
  PREAUTH_PENDING: "Autorisation",
  SEARCHING: "Recherche",
  NO_DRIVER_FOUND: "Aucun chauffeur",
  ACCEPTED: "Chauffeur assigné",
  DRIVER_EN_ROUTE: "En approche",
  DRIVER_ARRIVED: "Au point de départ",
  IN_PROGRESS: "En cours",
  COMPLETED: "Terminée",
  PAID: "Terminée",
  CANCELLED_BY_PASSENGER: "Annulée",
  CANCELLED_BY_DRIVER: "Annulée",
  CANCELLED_BY_ADMIN: "Annulée",
};

export interface DemoQuote extends DemoRoute {
  id: string;
  fareCents: number;
  earningsCents: number;
  expiresAt: number;
}

export interface DemoRide extends DemoRoute {
  id: string;
  quoteId: string;
  status: DemoRideStatus;
  authorization: "held" | "released" | "captured";
  fareCents: number;
  earningsCents: number;
  bookedAt: number;
  offerExpiresAt: number;
  assignedAt?: number;
  events: { status: DemoRideStatus; at: number }[];
}

export interface DemoSnapshot {
  revision: number;
  bookingsPaused: boolean;
  driverOnline: boolean;
  documentsApproved: boolean;
  quote: DemoQuote | null;
  riderPin: string | null;
  rides: DemoRide[];
}

export type DemoAction =
  | { action: "quote"; pickup: PlaceId; dropoff: PlaceId }
  | { action: "book"; quoteId: string }
  | { action: "driverOnline"; online: boolean }
  | { action: "setBookingsPaused"; paused: boolean }
  | { action: "approveDocuments" | "reset" }
  | { action: "accept" | "decline" | "depart" | "arrive" | "finish" | "cancelRider" | "cancelOps"; rideId: string }
  | { action: "start"; rideId: string; pin: string };

export function isActiveRide({ status }: Pick<DemoRide, "status">) {
  return status === "SEARCHING" || status === "ACCEPTED" || status === "DRIVER_EN_ROUTE" ||
    status === "DRIVER_ARRIVED" || status === "IN_PROGRESS";
}

export function isAssignedRide({ status }: Pick<DemoRide, "status">) {
  return status === "ACCEPTED" || status === "DRIVER_EN_ROUTE" || status === "DRIVER_ARRIVED" || status === "IN_PROGRESS";
}

export const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const distance = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
export const clock = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", timeStyle: "short" });
