import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { acceptRideAtomic } from "./matcher";

const prisma = new PrismaClient();

describe("acceptRideAtomic – Concurrence", () => {
  const rideId = process.env.TEST_SEARCHING_RIDE_ID;
  const driverA = process.env.TEST_DRIVER_A_ID;
  const driverB = process.env.TEST_DRIVER_B_ID;

  it("garantit qu'un seul chauffeur remporte la course lors d'acceptations simultanées", { skip: !rideId || !driverA || !driverB }, async () => {
    try {
      const [resA, resB] = await Promise.all([
        acceptRideAtomic(prisma, { rideId: rideId!, driverId: driverA!, actorUserId: "userA" }),
        acceptRideAtomic(prisma, { rideId: rideId!, driverId: driverB!, actorUserId: "userB" }),
      ]);
      const winners = [resA, resB].filter((r) => r.ok);
      assert.equal(winners.length, 1);
    } finally {
      await prisma.$disconnect();
    }
  });
});
