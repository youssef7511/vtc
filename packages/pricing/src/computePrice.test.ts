import { describe, expect, it } from "vitest";
import { computePrice, PricingRule } from "./computePrice";

const ECO_RULE: PricingRule = {
  baseFareCents: 90,
  perKmCents: 85,
  perMinCents: 22,
  minFareCents: 700,
  commissionRate: 0.06,
  bookingFeeHTCents: 40,
  maxSurge: 1.4,
  driverMinNetFareCents: 650,
  driverMinNetPerKmCents: 80,
  driverMinNetPerMinCents: 20,
  transportVatRate: 0.1,
  platformVatRate: 0.2,
};

describe("computePrice – Kours", () => {
  it("applique le tarif minimum ECO et vérifie l'invariant comptable au centime", () => {
    const res = computePrice(ECO_RULE, 1, 3, 1);
    expect(res.transportTTCCents).toBe(700);
    expect(res.clientTotalTTCCents).toBe(
      res.driverNetEarningsCents + res.platformTotalTTCCents,
    );
    expect(res.driverNetEarningsCents).toBeGreaterThanOrEqual(650);
  });

  it("calcule correctement une course standard de 10 km et 20 min", () => {
    const res = computePrice(ECO_RULE, 10, 20, 1);
    expect(res.transportTTCCents).toBe(1380);
    expect(res.clientTotalTTCCents).toBe(
      res.driverNetEarningsCents + res.platformTotalTTCCents,
    );
  });

  it("plafonne la majoration dynamique à maxSurge", () => {
    const withOverSurge = computePrice(ECO_RULE, 8, 15, 3.0);
    const withMaxSurge = computePrice(ECO_RULE, 8, 15, 1.4);
    expect(withOverSurge.transportTTCCents).toBe(withMaxSurge.transportTTCCents);
  });

  it("protège le plancher chauffeur en réduisant la commission puis en relevant si besoin", () => {
    const highFloorRule: PricingRule = {
      ...ECO_RULE,
      driverMinNetFareCents: 1200,
      driverMinNetPerKmCents: 150,
    };
    const res = computePrice(highFloorRule, 5, 10, 1);
    expect(res.driverNetEarningsCents).toBeGreaterThanOrEqual(1200);
    expect(res.clientTotalTTCCents).toBe(
      res.driverNetEarningsCents + res.platformTotalTTCCents,
    );
  });
});
