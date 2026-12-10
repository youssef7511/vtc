import type { Prisma, VtcAccount } from "@prisma/client";
import { z } from "zod";
import { db, RequestError } from "./http";
import { accountHistoryPageSize, reportPeriods, shiftPeriod, parisMidnight, parisToday, type AccountHistory, type AccountTrip, type DriverReport, type ReportPeriod } from "./account-reports-model";
import { openRideStatuses } from "./model";

export const accountReportFilters = z.object({
  page: z.coerce.number().int().positive().max(1_000_000).default(1),
  day: z.string().date().optional(),
  period: z.enum(reportPeriods).default("day"),
});

const select = {
  id: true, pickup: true, dropoff: true, createdAt: true, completedAt: true, status: true, vehicleClass: true,
  payment: { select: { amountCents: true, commissionBps: true, commissionCents: true, currency: true, method: true } },
} satisfies Prisma.VtcTripSelect;
type Trip = Prisma.VtcTripGetPayload<{ select: typeof select }>;

function present({ payment, completedAt, createdAt, ...trip }: Trip, driver: boolean): AccountTrip {
  const fare = payment?.currency === "EUR" ? payment : null;
  return {
    ...trip, createdAt: createdAt.toISOString(), completedAt: completedAt?.toISOString() ?? null,
    method: payment?.method ?? null, grossCents: fare?.amountCents ?? null,
    ...(driver ? { commissionBps: fare?.commissionBps ?? null, commissionCents: fare?.commissionCents ?? null } : {}),
  };
}

async function pageOfTrips(tx: Prisma.TransactionClient, where: Prisma.VtcTripWhereInput, requested: number, driver: boolean, dayReport = false): Promise<AccountHistory> {
  const total = await tx.vtcTrip.count({ where });
  const page = Math.min(requested, Math.max(1, Math.ceil(total / accountHistoryPageSize)));
  const trips = await tx.vtcTrip.findMany({
    where, select, orderBy: [{ [dayReport ? "completedAt" : "createdAt"]: "desc" }, { id: "desc" }],
    skip: (page - 1) * accountHistoryPageSize, take: accountHistoryPageSize,
  });
  return { trips: trips.map((trip) => present(trip, driver)), page, total };
}

export function accountHistory(account: VtcAccount, page: number) {
  if (account.role !== "PASSENGER" && account.role !== "DRIVER") throw new RequestError(403, "Cet historique est réservé à votre compte passager ou chauffeur.");
  const driver = account.role === "DRIVER";
  return db.$transaction((tx) => pageOfTrips(tx, {
    ...(driver ? { driverId: account.id } : { riderId: account.id }), status: { notIn: openRideStatuses },
  }, page, driver), { isolationLevel: "RepeatableRead" });
}

export function driverReport(account: VtcAccount, page: number, day = parisToday(), period: ReportPeriod = "day"): Promise<DriverReport> {
  if (account.role !== "DRIVER") throw new RequestError(403, "Le rapport est réservé au chauffeur.");
  const from = shiftPeriod(day, period, 0);
  const until = shiftPeriod(day, period, 1);
  const where = {
    driverId: account.id, status: "COMPLETED",
    completedAt: { gte: parisMidnight(from), lt: parisMidnight(until) },
  } satisfies Prisma.VtcTripWhereInput;
  return db.$transaction(async (tx) => {
    const history = await pageOfTrips(tx, where, page, true, true);
    const recorded = await tx.vtcPayment.aggregate({
      where: { trip: where, currency: "EUR", amountCents: { not: null }, commissionCents: { not: null } },
      _sum: { amountCents: true, commissionCents: true }, _count: { _all: true },
    });
    const grossCents = recorded._sum.amountCents ?? 0;
    const commissionCents = recorded._sum.commissionCents ?? 0;
    return {
      ...history, day, period, from, until,
      totals: { grossCents, commissionCents, netCents: grossCents - commissionCents, withoutFare: history.total - recorded._count._all },
    };
  }, { isolationLevel: "RepeatableRead" });
}
