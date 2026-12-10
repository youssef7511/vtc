import { PrismaClient, RideOfferStatus, RideStatus, VehicleCategory } from "@prisma/client";
import { evaluateDriverCompliance, DriverComplianceInput } from "@kours/compliance";

export interface CandidateDriver {
  id: string;
  distM: number;
}

export interface AcceptRideResult {
  ok: boolean;
  reason?:
    | "RIDE_NOT_FOUND_OR_NOT_SEARCHING"
    | "DRIVER_NOT_AVAILABLE"
    | "OFFER_INVALID_OR_EXPIRED"
    | "DRIVER_NON_COMPLIANT";
  rideId: string;
  driverId: string;
}

export async function findCandidateDrivers(
  prisma: PrismaClient,
  params: {
    rideId: string;
    pickupLat: number;
    pickupLng: number;
    category: VehicleCategory;
    radiusMeters: number;
    limit?: number;
  },
): Promise<CandidateDriver[]> {
  const limit = params.limit ?? 5;

  const rows = await prisma.$queryRaw<Array<{ id: string; dist_m: number }>>`
    SELECT
      d.id,
      ST_Distance(
        d."lastLocation",
        ST_SetSRID(ST_MakePoint(${params.pickupLng}, ${params.pickupLat}), 4326)::geography
      )::float8 AS dist_m
    FROM "DriverProfile" d
    INNER JOIN "Vehicle" v
      ON v."driverId" = d.id
     AND v.category = ${params.category}::"VehicleCategory"
     AND v."isActive" = true
    WHERE d.status = 'ACTIVE'::"DriverStatus"
      AND d.availability = 'ONLINE'::"DriverAvailability"
      AND d."suspendAfterRide" = false
      AND d."lastLocation" IS NOT NULL
      AND d."lastLocationAt" > (now() - interval '30 seconds')
      AND ST_DWithin(
        d."lastLocation",
        ST_SetSRID(ST_MakePoint(${params.pickupLng}, ${params.pickupLat}), 4326)::geography,
        ${params.radiusMeters}
      )
      AND NOT EXISTS (
        SELECT 1
        FROM "RideOffer" o
        WHERE o."rideId" = ${params.rideId}
          AND o."driverId" = d.id
      )
    ORDER BY dist_m ASC
    LIMIT ${limit};
  `;

  return rows.map((r) => ({ id: r.id, distM: Math.round(r.dist_m) }));
}

export async function acceptRideAtomic(
  prisma: PrismaClient,
  params: {
    rideId: string;
    driverId: string;
    actorUserId: string;
    now?: Date;
  },
): Promise<AcceptRideResult> {
  const now = params.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const lockedRides = await tx.$queryRaw<Array<{ id: string; vehicleId: string | null }>>`
      SELECT id, "vehicleId"
      FROM "Ride"
      WHERE id = ${params.rideId}
        AND status = 'SEARCHING'::"RideStatus"
      FOR UPDATE;
    `;

    if (lockedRides.length === 0) {
      return {
        ok: false,
        reason: "RIDE_NOT_FOUND_OR_NOT_SEARCHING",
        rideId: params.rideId,
        driverId: params.driverId,
      };
    }

    const lockedDrivers = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM "DriverProfile"
      WHERE id = ${params.driverId}
        AND availability = 'ONLINE'::"DriverAvailability"
        AND "suspendAfterRide" = false
      FOR UPDATE;
    `;

    if (lockedDrivers.length === 0) {
      return {
        ok: false,
        reason: "DRIVER_NOT_AVAILABLE",
        rideId: params.rideId,
        driverId: params.driverId,
      };
    }

    const offer = await tx.rideOffer.findUnique({
      where: {
        rideId_driverId: {
          rideId: params.rideId,
          driverId: params.driverId,
        },
      },
    });

    if (!offer || offer.status !== RideOfferStatus.PENDING || offer.expiresAt <= now) {
      return {
        ok: false,
        reason: "OFFER_INVALID_OR_EXPIRED",
        rideId: params.rideId,
        driverId: params.driverId,
      };
    }

    const driverFull = await tx.driverProfile.findUnique({
      where: { id: params.driverId },
      include: { documents: true, vehicles: { where: { isActive: true }, take: 1 } },
    });

    if (!driverFull) {
      return {
        ok: false,
        reason: "DRIVER_NOT_AVAILABLE",
        rideId: params.rideId,
        driverId: params.driverId,
      };
    }

    const complianceInput: DriverComplianceInput = {
      status: driverFull.status,
      stripeOnboardingDone: driverFull.stripeOnboardingDone,
      nextAnnualAuditDueAt: driverFull.nextAnnualAuditDueAt,
      documents: driverFull.documents,
    };

    const compliance = evaluateDriverCompliance(complianceInput, now);
    if (!compliance.isCompliant) {
      return {
        ok: false,
        reason: "DRIVER_NON_COMPLIANT",
        rideId: params.rideId,
        driverId: params.driverId,
      };
    }

    await tx.rideOffer.update({
      where: { id: offer.id },
      data: {
        status: RideOfferStatus.ACCEPTED,
        respondedAt: now,
      },
    });

    await tx.rideOffer.updateMany({
      where: {
        rideId: params.rideId,
        status: RideOfferStatus.PENDING,
        NOT: { id: offer.id },
      },
      data: {
        status: RideOfferStatus.CANCELLED,
        respondedAt: now,
      },
    });

    await tx.driverProfile.update({
      where: { id: params.driverId },
      data: {
        availability: "BUSY",
      },
    });

    const orderNumber = `KRS-${now.getFullYear()}-${params.rideId.slice(-6).toUpperCase()}`;
    const activeVehicleId = lockedRides[0].vehicleId ?? driverFull.vehicles[0]?.id ?? null;

    await tx.ride.update({
      where: { id: params.rideId },
      data: {
        status: RideStatus.ACCEPTED,
        driverId: params.driverId,
        vehicleId: activeVehicleId,
        acceptedAt: now,
        orderNumber,
        orderIssuedAt: now,
      },
    });

    await tx.rideEvent.create({
      data: {
        rideId: params.rideId,
        fromState: RideStatus.SEARCHING,
        toState: RideStatus.ACCEPTED,
        actorId: params.actorUserId,
        payload: { driverId: params.driverId, orderNumber },
      },
    });

    return {
      ok: true,
      rideId: params.rideId,
      driverId: params.driverId,
    };
  });
}
