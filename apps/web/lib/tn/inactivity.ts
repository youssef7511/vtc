import type { Prisma, VtcAccount } from "@prisma/client";

const week = 7 * 24 * 60 * 60 * 1000;
const active = ["ACCEPTED", "DRIVER_EN_ROUTE", "DRIVER_ARRIVED", "IN_PROGRESS"] as const;

export function inactivityPolicyEnabled() {
  return process.env.KOURS_INACTIVITY_POLICY_ENABLED === "1";
}

export function suspensionEnd(start: Date) {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 2);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

export function suspended(account: Pick<VtcAccount, "inactivitySuspendedUntil">, now: Date) {
  return inactivityPolicyEnabled() && !!account.inactivitySuspendedUntil && account.inactivitySuspendedUntil > now;
}

export async function sweepInactivity(tx: Prisma.TransactionClient, now: Date) {
  if (!inactivityPolicyEnabled()) return [];
  const cutoff = new Date(now.getTime() - week);
  const until = suspensionEnd(now);
  const updated = await tx.vtcAccount.updateManyAndReturn({
    where: {
      role: "DRIVER", disabledAt: null, approvedAt: { not: null },
      inactivitySuspendedUntil: null,
      OR: [{ lastDriverActivityAt: { lte: cutoff } }, { lastDriverActivityAt: null, approvedAt: { lte: cutoff } }],
      driverTrips: { none: { status: { in: [...active] } } },
    },
    data: { inactivitySuspendedUntil: until, online: false, locationAt: null, latitude: null, longitude: null, accuracyM: null },
    select: { id: true },
  });
  if (!updated.length) return [];
  await tx.vtcEvent.createMany({ data: updated.map(({ id }) => ({
    action: "DRIVER_INACTIVITY_SUSPENDED", detail: id,
  })) });
  return updated.map(({ id }) => id);
}

export async function recordActivity(tx: Prisma.TransactionClient, account: VtcAccount, now: Date) {
  if (account.role !== "DRIVER" || !account.approvedAt || suspended(account, now)) return;
  const expired = account.inactivitySuspendedUntil && account.inactivitySuspendedUntil <= now;
  if (!expired && account.lastDriverActivityAt && now.getTime() - account.lastDriverActivityAt.getTime() < 15 * 60_000) return;
  await tx.vtcAccount.update({ where: { id: account.id }, data: {
    lastDriverActivityAt: now, ...(expired ? { inactivitySuspendedUntil: null } : {}),
  } });
}
