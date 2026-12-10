import Stripe from "stripe";

let stripe: Stripe | undefined;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY manquante dans les variables d'environnement.");

  return stripe ??= new Stripe(key, {
    apiVersion: "2025-02-24.acacia",
    typescript: true,
  });
}

const AUTHORIZATION_MARGIN_MULTIPLIER = 1.15;

export async function createRidePreauthorization(params: {
  rideId: string;
  passengerId: string;
  customerId: string;
  paymentMethodId: string;
  clientTotalTTCCents: number;
}): Promise<Stripe.PaymentIntent> {
  const preauthAmountCents = Math.round(
    params.clientTotalTTCCents * AUTHORIZATION_MARGIN_MULTIPLIER,
  );

  return getStripe().paymentIntents.create(
    {
      amount: preauthAmountCents,
      currency: "eur",
      customer: params.customerId,
      payment_method: params.paymentMethodId,
      capture_method: "manual",
      confirm: true,
      off_session: true,
      metadata: {
        rideId: params.rideId,
        passengerId: params.passengerId,
        fixedFareTTCCents: String(params.clientTotalTTCCents),
      },
    },
    {
      idempotencyKey: `preauth_${params.rideId}`,
    },
  );
}

export async function captureRidePayment(params: {
  rideId: string;
  paymentIntentId: string;
  finalAmountToCaptureCents: number;
}): Promise<Stripe.PaymentIntent> {
  return getStripe().paymentIntents.capture(
    params.paymentIntentId,
    {
      amount_to_capture: params.finalAmountToCaptureCents,
    },
    {
      idempotencyKey: `capture_${params.rideId}_${params.finalAmountToCaptureCents}`,
    },
  );
}

export async function transferDriverNetEarnings(params: {
  rideId: string;
  chargeId: string;
  driverStripeAccountId: string;
  driverNetEarningsCents: number;
}): Promise<Stripe.Transfer> {
  return getStripe().transfers.create(
    {
      amount: params.driverNetEarningsCents,
      currency: "eur",
      destination: params.driverStripeAccountId,
      transfer_group: params.rideId,
      source_transaction: params.chargeId,
      metadata: {
        rideId: params.rideId,
      },
    },
    {
      idempotencyKey: `transfer_${params.rideId}_${params.driverStripeAccountId}`,
    },
  );
}
