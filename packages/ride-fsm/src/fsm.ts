import { RideStatus } from "@prisma/client";

export const ALLOWED_RIDE_TRANSITIONS: Record<RideStatus, ReadonlyArray<RideStatus>> = {
  DRAFT: [RideStatus.PREAUTH_PENDING, RideStatus.CANCELLED_BY_PASSENGER],
  PREAUTH_PENDING: [
    RideStatus.SEARCHING,
    RideStatus.PAYMENT_FAILED,
    RideStatus.CANCELLED_BY_PASSENGER,
  ],
  PAYMENT_FAILED: [RideStatus.PREAUTH_PENDING, RideStatus.CANCELLED_BY_PASSENGER],
  SEARCHING: [
    RideStatus.ACCEPTED,
    RideStatus.NO_DRIVER_FOUND,
    RideStatus.CANCELLED_BY_PASSENGER,
  ],
  NO_DRIVER_FOUND: [RideStatus.SEARCHING, RideStatus.CANCELLED_BY_PASSENGER],
  ACCEPTED: [
    RideStatus.DRIVER_EN_ROUTE,
    RideStatus.SEARCHING,
    RideStatus.CANCELLED_BY_PASSENGER,
    RideStatus.CANCELLED_BY_ADMIN,
  ],
  DRIVER_EN_ROUTE: [
    RideStatus.DRIVER_ARRIVED,
    RideStatus.SEARCHING,
    RideStatus.CANCELLED_BY_PASSENGER,
    RideStatus.CANCELLED_BY_ADMIN,
  ],
  DRIVER_ARRIVED: [
    RideStatus.IN_PROGRESS,
    RideStatus.CANCELLED_BY_PASSENGER,
    RideStatus.CANCELLED_BY_DRIVER,
    RideStatus.CANCELLED_BY_ADMIN,
  ],
  IN_PROGRESS: [RideStatus.COMPLETED, RideStatus.CANCELLED_BY_ADMIN],
  COMPLETED: [RideStatus.PAID, RideStatus.PAYMENT_FAILED],
  PAID: [],
  CANCELLED_BY_PASSENGER: [],
  CANCELLED_BY_DRIVER: [],
  CANCELLED_BY_ADMIN: [],
};

export function canTransitionRide(from: RideStatus, to: RideStatus): boolean {
  return ALLOWED_RIDE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertRideTransition(from: RideStatus, to: RideStatus): void {
  if (!canTransitionRide(from, to)) {
    throw new Error(`Transition de course interdite : ${from} -> ${to}`);
  }
}
