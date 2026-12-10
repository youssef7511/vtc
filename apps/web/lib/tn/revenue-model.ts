import type { PaymentMode, VehicleClass } from "./model";

export const maxFareCents = 2_147_483_647;
export const fareRecordedAction = "FARE_RECORDED";
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const formatEuro = (cents: number) => euros.format(cents / 100);

export function splitTransportVat(amountCents: number, regime: "FRANCHISE_BASE" | "ASSUJETTI_10") {
  const vatBps = regime === "ASSUJETTI_10" ? 1_000 : 0;
  const denominator = 10_000 + vatBps;
  const amountHtCents = Math.floor((amountCents * 10_000 + denominator / 2) / denominator);
  return { amountHtCents, vatCents: amountCents - amountHtCents, vatBps };
}

export function canRecordFare(payment: { currency: string; status: string } | null) {
  return !payment || (payment.currency === "EUR" && ["AWAITING_FARE", fareRecordedAction].includes(payment.status));
}

export function commissionInCents(amountCents: number, basisPoints: number) {
  return Math.floor((amountCents * basisPoints + 5_000) / 10_000);
}

export type FareRevision = {
  amountCents: number;
  previousAmountCents: number | null;
  commissionCents: number;
  commissionBps: number;
};

export type RevenueTotals = {
  trips: number;
  withoutFare: number;
  grossCents: number;
  commissionCents: number;
};

export type RevenueDriver = { id: string; name: string; plate: string | null };

export type RevenueReport = {
  totals: RevenueTotals;
  drivers: RevenueDriver[];
  byDriver: (RevenueDriver & RevenueTotals)[];
  trips: {
    id: string;
    completedAt: string;
    pickup: string;
    dropoff: string;
    driverName: string;
    vehicleClass: VehicleClass;
    method: PaymentMode | null;
    amountCents: number | null;
    amountHtCents: number | null;
    vatCents: number | null;
    vatBps: number | null;
    commissionBps: number;
    commissionCents: number | null;
    version: number;
    editable: boolean;
    revisions: (FareRevision & { id: string; at: string; by: string | null })[];
  }[];
  page: number;
  pageSize: number;
};
