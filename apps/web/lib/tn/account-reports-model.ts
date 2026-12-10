import type { PaymentMode, VehicleClass } from "./model";
import type { RideStatus } from "@prisma/client";

export const accountHistoryPageSize = 20;
const parisCalendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const parisOffset = new Intl.DateTimeFormat("en", { timeZone: "Europe/Paris", timeZoneName: "longOffset" });
export const formatReportDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", dateStyle: "long" });
export const formatTripClock = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", timeStyle: "short" });
export const reportPeriods = ["day", "week", "month", "year"] as const;
export type ReportPeriod = typeof reportPeriods[number];
export const reportPeriodLabels: Record<ReportPeriod, string> = { day: "Jour", week: "Semaine", month: "Mois", year: "Année" };
const reportMonth = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });

export function parisDate(date: Date) {
  const parts = parisCalendar.formatToParts(date);
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value).join("-");
}

export function parisToday() {
  return parisDate(new Date());
}

export function shiftPeriod(day: string, period: ReportPeriod, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  if (period === "year") {
    date.setUTCMonth(0, 1);
    date.setUTCFullYear(date.getUTCFullYear() + offset);
  } else if (period === "month") {
    date.setUTCMonth(date.getUTCMonth() + offset, 1);
  } else {
    const days = period === "week" ? offset * 7 - (date.getUTCDay() + 6) % 7 : offset;
    date.setUTCDate(date.getUTCDate() + days);
  }
  return date.toISOString().split("T")[0];
}

export function reportPeriodTitle(day: string, period: ReportPeriod) {
  const first = shiftPeriod(day, period, 0);
  const date = new Date(`${first}T00:00:00Z`);
  if (period === "year") return first.slice(0, 4);
  if (period === "month") return reportMonth.format(date);
  if (period === "day") return formatReportDay.format(date);
  const last = shiftDay(shiftPeriod(day, period, 1), -1);
  return `${formatReportDay.format(date)} – ${formatReportDay.format(new Date(`${last}T00:00:00Z`))}`;
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().split("T")[0];
}

export function parisMidnight(day: string, nextDay = false) {
  const date = nextDay ? shiftDay(day, 1) : day;
  const zone = parisOffset.formatToParts(new Date(`${date}T00:00:00Z`)).find((part) => part.type === "timeZoneName")?.value;
  return new Date(`${date}T00:00:00${zone?.slice(3) || "Z"}`);
}

export type AccountTrip = {
  id: string;
  pickup: string;
  dropoff: string;
  status: RideStatus;
  vehicleClass: VehicleClass;
  createdAt: string;
  completedAt: string | null;
  method: PaymentMode | null;
  grossCents: number | null;
  commissionBps?: number | null;
  commissionCents?: number | null;
};

export type AccountHistory = { trips: AccountTrip[]; page: number; total: number };
export type DriverReport = AccountHistory & {
  day: string;
  period: ReportPeriod;
  from: string;
  until: string;
  totals: { grossCents: number; commissionCents: number; netCents: number; withoutFare: number };
};

export function groupAccountTrips(trips: AccountTrip[], report: boolean) {
  const days = new Map<string, AccountTrip[]>();
  for (const trip of trips) {
    const day = parisDate(new Date(report ? trip.completedAt ?? trip.createdAt : trip.createdAt));
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(trip);
  }
  return [...days];
}
