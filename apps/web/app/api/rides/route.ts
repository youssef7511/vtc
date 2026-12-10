import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import * as crypto from "node:crypto";
import { PrismaClient, RideStatus, VehicleCategory } from "@prisma/client";
import { computePrice } from "@kours/pricing";
import { createRidePreauthorization } from "@/lib/stripe";
import { requireAuth, AuthError } from "@/lib/auth";

const prisma = new PrismaClient();

const createRideSchema = z.object({
  category: z.nativeEnum(VehicleCategory),
  pickupAddress: z.string().min(4),
  pickupLat: z.number(),
  pickupLng: z.number(),
  dropoffAddress: z.string().min(4),
  dropoffLat: z.number(),
  dropoffLng: z.number(),
  distanceKm: z.number().positive(),
  durationMin: z.number().int().positive(),
  stripeCustomerId: z.string().min(3),
  stripePaymentMethodId: z.string().min(3),
  zoneCode: z.string().default("FR_DEFAULT"),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req, ["PASSENGER"]);
    const body = createRideSchema.parse(await req.json());

    const rule = await prisma.pricingRule.findUnique({
      where: {
        zoneCode_category: {
          zoneCode: body.zoneCode,
          category: body.category,
        },
      },
    });

    if (!rule || !rule.isActive) {
      return NextResponse.json({ ok: false, error: "PRICING_RULE_NOT_FOUND" }, { status: 404 });
    }

    const breakdown = computePrice(rule, body.distanceKm, body.durationMin, 1.0);
    const pinCode = String(crypto.randomInt(1000, 10000));

    const ride = await prisma.ride.create({
      data: {
        passengerId: session.userId,
        category: body.category,
        status: RideStatus.PREAUTH_PENDING,
        pinCode,
        pickupAddress: body.pickupAddress,
        pickupLat: body.pickupLat,
        pickupLng: body.pickupLng,
        dropoffAddress: body.dropoffAddress,
        dropoffLat: body.dropoffLat,
        dropoffLng: body.dropoffLng,
        distanceKm: body.distanceKm,
        durationMin: body.durationMin,
        surgeMultiplier: 1.0,
        transportTTCCents: breakdown.transportTTCCents,
        transportHTCents: breakdown.transportHTCents,
        transportVatAmountCents: breakdown.transportVatAmountCents,
        commissionHTCents: breakdown.commissionHTCents,
        bookingFeeHTCents: breakdown.bookingFeeHTCents,
        platformVatAmountCents: breakdown.platformVatAmountCents,
        platformTotalTTCCents: breakdown.platformTotalTTCCents,
        platformSubsidyCents: breakdown.platformSubsidyCents,
        clientTotalTTCCents: breakdown.clientTotalTTCCents,
        driverNetEarningsCents: breakdown.driverNetEarningsCents,
        events: {
          create: {
            fromState: null,
            toState: RideStatus.PREAUTH_PENDING,
            actorId: session.userId,
          },
        },
      },
    });

    try {
      const pi = await createRidePreauthorization({
        rideId: ride.id,
        passengerId: session.userId,
        customerId: body.stripeCustomerId,
        paymentMethodId: body.stripePaymentMethodId,
        clientTotalTTCCents: breakdown.clientTotalTTCCents,
      });

      if (pi.status === "requires_capture") {
        const updated = await prisma.ride.update({
          where: { id: ride.id },
          data: {
            status: RideStatus.SEARCHING,
            stripePaymentIntentId: pi.id,
            events: {
              create: {
                fromState: RideStatus.PREAUTH_PENDING,
                toState: RideStatus.SEARCHING,
                actorId: session.userId,
                payload: { paymentIntentId: pi.id },
              },
            },
          },
        });

        return NextResponse.json({ ok: true, ride: updated });
      }

      return NextResponse.json({
        ok: true,
        requiresAction: true,
        clientSecret: pi.client_secret,
        rideId: ride.id,
      });
    } catch (stripeErr) {
      await prisma.ride.update({
        where: { id: ride.id },
        data: {
          status: RideStatus.PAYMENT_FAILED,
          events: {
            create: {
              fromState: RideStatus.PREAUTH_PENDING,
              toState: RideStatus.PAYMENT_FAILED,
              actorId: session.userId,
              payload: { error: String(stripeErr) },
            },
          },
        },
      });

      return NextResponse.json({ ok: false, error: "PAYMENT_PREAUTH_FAILED" }, { status: 402 });
    }
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ ok: false, error: err.code }, { status: err.status });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.flatten() }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
