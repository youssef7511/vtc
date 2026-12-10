import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PrismaClient, VehicleCategory } from "@prisma/client";
import { computePrice } from "@kours/pricing";
import { requireAuth, AuthError } from "@/lib/auth";

const prisma = new PrismaClient();

const quoteSchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  distanceKm: z.number().positive().max(1000),
  durationMin: z.number().int().positive().max(1440),
  zoneCode: z.string().default("FR_DEFAULT"),
});

export async function POST(req: NextRequest) {
  try {
    await requireAuth(req, ["PASSENGER", "ADMIN"]);
    const body = quoteSchema.parse(await req.json());

    const rules = await prisma.pricingRule.findMany({
      where: {
        zoneCode: body.zoneCode,
        isActive: true,
      },
    });

    const [activeSearches, onlineDrivers] = await Promise.all([
      prisma.ride.count({ where: { status: "SEARCHING" } }),
      prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count
        FROM "DriverProfile"
        WHERE status = 'ACTIVE'
          AND availability = 'ONLINE'
          AND "lastLocation" IS NOT NULL
          AND ST_DWithin(
            "lastLocation",
            ST_SetSRID(ST_MakePoint(${body.pickupLng}, ${body.pickupLat}), 4326)::geography,
            3000
          );
      `,
    ]);

    const availableCount = Number(onlineDrivers[0]?.count ?? 0);
    const rawSurge =
      availableCount === 0 && activeSearches > 0
        ? 1.3
        : availableCount > 0 && activeSearches / availableCount > 1.5
          ? 1.25
          : 1.0;

    const quotes: Record<string, ReturnType<typeof computePrice> & { surgeApplied: number }> = {};

    for (const category of [
      VehicleCategory.ECO,
      VehicleCategory.BERLINE,
      VehicleCategory.VAN,
    ]) {
      const rule = rules.find((r) => r.category === category);
      if (!rule) continue;

      const breakdown = computePrice(rule, body.distanceKm, body.durationMin, rawSurge);
      quotes[category] = {
        ...breakdown,
        surgeApplied: Math.min(rawSurge, rule.maxSurge),
      };
    }

    return NextResponse.json({
      ok: true,
      distanceKm: body.distanceKm,
      durationMin: body.durationMin,
      quotes,
    });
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
