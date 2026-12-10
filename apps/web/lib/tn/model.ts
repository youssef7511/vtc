import type { RideStatus, VtcPaymentMethod, VtcVehicleClass, VtcRole } from "@prisma/client";
export { inPilot, pilotBounds } from "./pilot-geography";

export type Point = { lat: number; lng: number };
export type Stop = Point & { name: string };
export type DriverPoint = Point & { accuracy: number; capturedAt: string };
export const driverLocationTtlMs = 60_000;
export const openRideStatuses: RideStatus[] = ["SEARCHING", "ACCEPTED", "DRIVER_EN_ROUTE", "DRIVER_ARRIVED", "IN_PROGRESS"];
export function hasFreshLocation(locationAt: string | null, now = Date.now()) {
  return !!locationAt && now - Date.parse(locationAt) <= driverLocationTtlMs;
}
export const paymentModes = ["CASH", "CARD"] as const;
export const paymentNames: Record<VtcPaymentMethod, string> = { CASH: "Espèces", CARD: "Carte bancaire" };
export type PaymentMode = VtcPaymentMethod;
export type VehicleClass = VtcVehicleClass;
export const vehicleClasses = ["CLASSIC", "VAN"] as const;
export const vehicleClassNames: Record<VehicleClass, string> = { CLASSIC: "Classique", VAN: "Van" };
export const commissionBpsByClass: Record<VehicleClass, number> = { CLASSIC: 600, VAN: 700 };
const commissionPercent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 2 });
export const formatCommission = (basisPoints: number) => commissionPercent.format(basisPoints / 10_000);
export interface BookingProof {
  operatorName: string;
  siren: string;
  revtcRef: string;
  contact: string;
  passengerName: string;
  passengerPhone: string;
  bookedAt: string;
  pickupAt: string;
  pickup: string;
}
export interface LiveTrip {
  id: string;
  status: RideStatus;
  vehicleClass: VehicleClass;
  pickup: Stop;
  dropoff: Stop;
  createdAt: string;
  expiresAt: string;
  pin?: string;
  rider?: string;
  payment?: { method: PaymentMode; status: string; amountCents: number | null; amountHtCents: number | null; vatCents: number | null; commissionBps?: number | null };
  operatorName?: string;
  bookingProof?: BookingProof;
  driver?: { name: string; vehicle: string | null; plate: string | null; position: DriverPoint | null };
  events: { action: string; at: string }[];
}
export interface Workspace {
  account: { id: string; role: VtcRole; name: string; operatorName?: string; approved: boolean; online: boolean; locationAt: string | null;
    vehicleClass: VehicleClass;
    acceptedPayments: PaymentMode[]; suspendedUntil: string | null; inactivityPolicy: boolean };
  paused: boolean;
  passengerLocationEnabled: boolean;
  driverLocationEnabled: boolean;
  trips: LiveTrip[];
  offers: LiveTrip[];
  drivers: { id: string; name: string; vehicle: string | null; plate: string | null; permit: string | null; approved: boolean; online: boolean; suspendedUntil: string | null; vehicleClass: VehicleClass }[];
  contacts: { id: string; name: string; email: string; subject: string; message: string; createdAt: string; readAt: string | null }[];
}

export const paris = { lat: 48.8566, lng: 2.3522 };
export const samples: Stop[] = [
  { name: "Place de la République, Paris", lat: 48.8675, lng: 2.3639 },
  { name: "Place de la Bastille, Paris", lat: 48.8531, lng: 2.3693 },
  { name: "Gare de Lyon, Paris", lat: 48.8448, lng: 2.3732 },
  { name: "La Défense, Courbevoie", lat: 48.8919, lng: 2.2414 },
];
export const statusText: Partial<Record<RideStatus, string>> = {
  SEARCHING: "Recherche d’un chauffeur", ACCEPTED: "Chauffeur assigné", DRIVER_EN_ROUTE: "Chauffeur en approche",
  DRIVER_ARRIVED: "Au point de départ", IN_PROGRESS: "Course en cours", COMPLETED: "Course terminée",
  NO_DRIVER_FOUND: "Aucun chauffeur trouvé", CANCELLED_BY_PASSENGER: "Annulée par le passager",
  CANCELLED_BY_DRIVER: "Annulée par le chauffeur", CANCELLED_BY_ADMIN: "Annulée par les opérations",
};

export function distanceKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function active(status: RideStatus) {
  return status === "SEARCHING" || assigned(status);
}
export function assigned(status: RideStatus) {
  return status === "ACCEPTED" || status === "DRIVER_EN_ROUTE" || status === "DRIVER_ARRIVED" || status === "IN_PROGRESS";
}
