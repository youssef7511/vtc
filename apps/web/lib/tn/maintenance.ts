import type { Prisma } from "@prisma/client";

export async function expireTrips(tx: Prisma.TransactionClient, now: Date) {
  const expired = await tx.vtcTrip.updateManyAndReturn({
    where: { status: "SEARCHING", expiresAt: { lte: now } },
    data: { status: "NO_DRIVER_FOUND" },
    select: { id: true, riderId: true },
  });
  if (expired.length) {
    await tx.vtcEvent.createMany({ data: expired.map(({ id }) => ({ tripId: id, action: "NO_DRIVER_FOUND" })) });
  }
  return expired.map(({ riderId }) => riderId);
}
