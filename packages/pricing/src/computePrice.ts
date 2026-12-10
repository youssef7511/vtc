export interface PricingRule {
  baseFareCents: number;
  perKmCents: number;
  perMinCents: number;
  minFareCents: number;
  commissionRate: number;
  bookingFeeHTCents: number;
  maxSurge: number;
  driverMinNetFareCents: number;
  driverMinNetPerKmCents: number;
  driverMinNetPerMinCents: number;
  transportVatRate: number;
  platformVatRate: number;
}

export interface PriceBreakdown {
  transportTTCCents: number;
  transportHTCents: number;
  transportVatAmountCents: number;
  commissionHTCents: number;
  bookingFeeHTCents: number;
  platformVatAmountCents: number;
  platformTotalTTCCents: number;
  clientTotalTTCCents: number;
  driverNetEarningsCents: number;
  platformSubsidyCents: number;
}

export function computePrice(
  rule: PricingRule,
  distanceKm: number,
  durationMin: number,
  surge = 1,
): PriceBreakdown {
  if (distanceKm < 0 || durationMin < 0) {
    throw new Error("Distance et durée doivent être positives ou nulles.");
  }

  const clampedSurge = Math.min(Math.max(surge, 1), rule.maxSurge);
  const rawTransportCents = Math.round(
    (rule.baseFareCents + distanceKm * rule.perKmCents + durationMin * rule.perMinCents) *
      clampedSurge,
  );

  const driverFloorCents = Math.max(
    rule.driverMinNetFareCents,
    Math.round(
      distanceKm * rule.driverMinNetPerKmCents + durationMin * rule.driverMinNetPerMinCents,
    ),
  );

  const buildBreakdown = (
    transportTTC: number,
    commissionHT: number,
    platformSubsidy: number,
  ): PriceBreakdown => {
    const transportHT = Math.round(transportTTC / (1 + rule.transportVatRate));
    const transportVatAmount = transportTTC - transportHT;

    const commissionVat = Math.round(commissionHT * rule.platformVatRate);
    const bookingFeeHT = rule.bookingFeeHTCents;
    const bookingFeeVat = Math.round(bookingFeeHT * rule.platformVatRate);
    const platformVatAmount = commissionVat + bookingFeeVat;

    const platformTotalTTC = commissionHT + bookingFeeHT + platformVatAmount;
    const clientTotalTTC = transportTTC + bookingFeeHT + bookingFeeVat;
    const driverNetEarnings = clientTotalTTC - platformTotalTTC;

    return {
      transportTTCCents: transportTTC,
      transportHTCents: transportHT,
      transportVatAmountCents: transportVatAmount,
      commissionHTCents: commissionHT,
      bookingFeeHTCents: bookingFeeHT,
      platformVatAmountCents: platformVatAmount,
      platformTotalTTCCents: platformTotalTTC,
      clientTotalTTCCents: clientTotalTTC,
      driverNetEarningsCents: driverNetEarnings,
      platformSubsidyCents: platformSubsidy,
    };
  };

  let transportTTC = Math.max(rawTransportCents, rule.minFareCents);

  const computeBaseCommissionHT = (ttc: number): number => {
    const ht = ttc / (1 + rule.transportVatRate);
    return Math.round(ht * rule.commissionRate);
  };

  let commissionHT = computeBaseCommissionHT(transportTTC);
  let breakdown = buildBreakdown(transportTTC, commissionHT, 0);

  if (breakdown.driverNetEarningsCents < driverFloorCents) {
    const missingCents = driverFloorCents - breakdown.driverNetEarningsCents;
    const reducibleHT = Math.min(
      commissionHT,
      Math.ceil(missingCents / (1 + rule.platformVatRate)),
    );
    const nextCommissionHT = Math.max(0, commissionHT - reducibleHT);
    const subsidy = commissionHT - nextCommissionHT;
    commissionHT = nextCommissionHT;
    breakdown = buildBreakdown(transportTTC, commissionHT, subsidy);
  }

  if (breakdown.driverNetEarningsCents < driverFloorCents) {
    transportTTC = Math.max(
      transportTTC,
      Math.round(driverFloorCents + commissionHT * (1 + rule.platformVatRate)),
    );
    breakdown = buildBreakdown(transportTTC, commissionHT, breakdown.platformSubsidyCents);
  }

  return breakdown;
}
