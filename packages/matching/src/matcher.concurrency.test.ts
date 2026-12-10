import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { acceptRideAtomic } from "./matcher";

const prisma = new PrismaClient();

describe("acceptRideAtomic – Concurrence", () => {
  const rideId = process.env.TEST_SEARCHING_RIDE_ID;
  const driverA = process.env.TEST_DRIVER_A_ID;
  const driverB = process.env.TEST_DRIVER_B_ID;

  it.skipIf(!rideId || !driverA || !driverB)("garantit qu'un seul chauffeur remporte la course lors d'acceptations simultanées", async () => {

    const [resA, resB] = await Promise.all([
      acceptRideAtomic(prisma, { rideId: rideId!, driverId: driverA!, actorUserId: "userA" }),
      acceptRideAtomic(prisma, { rideId: rideId!, driverId: driverB!, actorUserId: "userB" }),
    ]);

    const winners = [resA, resB].filter((r) => r.ok);
    expect(winners).toHaveLength(1);
  });
});
