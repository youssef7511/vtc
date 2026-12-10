import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { PrismaClient, RideStatus } from "@prisma/client";
import { getStripe, transferDriverNetEarnings } from "@/lib/stripe";
import { PayloadTooLargeError, readBoundedText } from "@/lib/tn/request-limits";

const prisma = new PrismaClient();

export async function POST(req: NextRequest) {
  if (process.env.KOURS_ENABLE_LEGACY_FRANCE !== "1") return new NextResponse(null, { status: 404 });
  const signature = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret || !process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "MISSING_SIGNATURE" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const rawBody = await readBoundedText(req, 256_000);
    event = getStripe().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return new NextResponse(null, { status: 413 });
    return NextResponse.json({ error: "INVALID_SIGNATURE" }, { status: 400 });
  }

  const alreadyProcessed = await prisma.stripeWebhookEvent.findUnique({
    where: { id: event.id },
  });
  if (alreadyProcessed) {
    return NextResponse.json({ received: true, deduplicated: true });
  }

  await prisma.$transaction(async (tx) => {
    await tx.stripeWebhookEvent.create({
      data: {
        id: event.id,
        eventType: event.type,
      },
    });

    if (event.type === "payment_intent.succeeded") {
      const pi = event.data.object as Stripe.PaymentIntent;
      const rideId = pi.metadata?.rideId;
      if (!rideId) return;

      const ride = await tx.ride.findUnique({
        where: { id: rideId },
        include: { driver: true },
      });

      if (!ride || ride.status === RideStatus.PAID) return;

      const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : null;

      let transferId: string | null = null;
      if (ride.driver?.stripeAccountId && chargeId && ride.driverNetEarningsCents > 0) {
        const transfer = await transferDriverNetEarnings({
          rideId: ride.id,
          chargeId,
          driverStripeAccountId: ride.driver.stripeAccountId,
          driverNetEarningsCents: ride.driverNetEarningsCents,
        });
        transferId = transfer.id;
      }

      await tx.ride.update({
        where: { id: ride.id },
        data: {
          status: RideStatus.PAID,
          stripeChargeId: chargeId,
          stripeTransferId: transferId,
          paidAt: new Date(),
          events: {
            create: {
              fromState: ride.status,
              toState: RideStatus.PAID,
              payload: { chargeId, transferId },
            },
          },
        },
      });
    }

    if (event.type === "account.updated") {
      const account = event.data.object as Stripe.Account;
      const isComplete = Boolean(account.charges_enabled && account.payouts_enabled);

      await tx.driverProfile.updateMany({
        where: { stripeAccountId: account.id },
        data: { stripeOnboardingDone: isComplete },
      });
    }
  });

  return NextResponse.json({ received: true });
}
