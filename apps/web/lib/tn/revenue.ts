import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./http";
import { commissionBpsByClass } from "./model";
import { canRecordFare, fareRecordedAction, type FareRevision, type RevenueDriver, type RevenueReport } from "./revenue-model";
import { parisMidnight } from "./account-reports-model";

const pageSize = 20;

export const revenueFilters = z.object({
  driverId: z.string().uuid().optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  page: z.coerce.number().int().min(1).default(1),
}).refine(({ from, to }) => !from || !to || from <= to);

type DriverTotals = RevenueDriver & {
  trips: number;
  withoutFare: number;
  grossCents: bigint;
  commissionCents: bigint;
};

export function revenueReport(filters: z.infer<typeof revenueFilters>, operatorId?: string): Promise<RevenueReport> {
  const from = filters.from ? parisMidnight(filters.from) : undefined;
  const until = filters.to ? parisMidnight(filters.to, true) : undefined;
  return db.$transaction(async (tx) => {
    const groups = await tx.$queryRaw<DriverTotals[]>`
      SELECT driver.id, driver.name, driver.plate,
             COUNT(*)::int AS trips,
             COUNT(*) FILTER (WHERE payment."commissionCents" IS NULL)::int AS "withoutFare",
             COALESCE(SUM(payment."amountCents") FILTER (WHERE payment."commissionCents" IS NOT NULL), 0) AS "grossCents",
             COALESCE(SUM(payment."commissionCents"), 0) AS "commissionCents"
      FROM "VtcTrip" AS trip
      JOIN "VtcAccount" AS driver ON driver.id = trip."driverId"
      LEFT JOIN "VtcPayment" AS payment ON payment."tripId" = trip.id AND payment.currency = 'EUR'
      WHERE trip.status = 'COMPLETED' AND trip."completedAt" IS NOT NULL
        ${operatorId ? Prisma.sql`AND trip."operatorId" = ${operatorId}` : Prisma.empty}
        ${filters.driverId ? Prisma.sql`AND trip."driverId" = ${filters.driverId}` : Prisma.empty}
        ${from ? Prisma.sql`AND trip."completedAt" >= ${from}` : Prisma.empty}
        ${until ? Prisma.sql`AND trip."completedAt" < ${until}` : Prisma.empty}
      GROUP BY driver.id, driver.name, driver.plate
      ORDER BY "commissionCents" DESC, driver.name ASC, driver.id ASC
    `;
    const byDriver = groups.map((group) => ({
      ...group, grossCents: Number(group.grossCents), commissionCents: Number(group.commissionCents),
    }));
    const totals = byDriver.reduce((sum, driver) => ({
      trips: sum.trips + driver.trips,
      withoutFare: sum.withoutFare + driver.withoutFare,
      grossCents: sum.grossCents + driver.grossCents,
      commissionCents: sum.commissionCents + driver.commissionCents,
    }), { trips: 0, withoutFare: 0, grossCents: 0, commissionCents: 0 });
    const page = Math.min(filters.page, Math.max(1, Math.ceil(totals.trips / pageSize)));
    const [drivers, trips] = await Promise.all([
      tx.vtcAccount.findMany({
        where: { role: "DRIVER", ...(operatorId ? { OR: [{ operatorId }, { driverTrips: { some: { operatorId } } }] } : {}) },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, plate: true },
      }),
      tx.vtcTrip.findMany({
        where: {
          status: "COMPLETED", driverId: filters.driverId ?? { not: null }, operatorId,
          completedAt: { not: null, gte: from, lt: until },
        },
        orderBy: [{ completedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true, pickup: true, dropoff: true, completedAt: true, vehicleClass: true,
          driver: { select: { name: true } },
          payment: true,
          events: {
            where: { action: fareRecordedAction, detail: { not: null } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: { id: true, createdAt: true, detail: true, actor: { select: { name: true } } },
          },
        },
      }),
    ]);
    return {
      totals, drivers, byDriver, page, pageSize,
      trips: trips.map(({ driver, payment, events, ...trip }) => ({
        ...trip,
        completedAt: trip.completedAt!.toISOString(),
        driverName: driver!.name,
        method: payment?.method ?? null,
        amountCents: payment?.currency === "EUR" ? payment.amountCents : null,
        amountHtCents: payment?.amountHtCents ?? null,
        vatCents: payment?.vatCents ?? null,
        vatBps: payment?.vatBps ?? null,
        commissionBps: payment?.commissionBps ?? commissionBpsByClass[trip.vehicleClass],
        commissionCents: payment?.currency === "EUR" ? payment.commissionCents : null,
        version: payment?.fareVersion ?? 0,
        editable: canRecordFare(payment),
        revisions: events.map((event) => ({
          ...JSON.parse(event.detail!) as FareRevision,
          id: event.id, at: event.createdAt.toISOString(), by: event.actor?.name ?? null,
        })),
      })),
    };
  }, { isolationLevel: "RepeatableRead" });
}
