import { PrismaClient, UserRole, VehicleCategory } from "@prisma/client";
import * as crypto from "node:crypto";

const prisma = new PrismaClient();

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@kours.fr";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe_Admin_2026!";

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: hashPassword(adminPassword),
      firstName: "Admin",
      lastName: "Kours",
      role: UserRole.ADMIN,
      isActive: true,
    },
  });

  const rules = [
    {
      zoneCode: "FR_DEFAULT",
      category: VehicleCategory.ECO,
      baseFareCents: 90,
      perKmCents: 85,
      perMinCents: 22,
      minFareCents: 700,
      waitingMinCents: 35,
      freeWaitingMinutes: 3,
      cancellationFeeCents: 500,
      commissionRate: 0.06,
      bookingFeeHTCents: 40,
      maxSurge: 1.4,
      driverMinNetFareCents: 650,
      driverMinNetPerKmCents: 80,
      driverMinNetPerMinCents: 20,
      transportVatRate: 0.10,
      platformVatRate: 0.20,
    },
    {
      zoneCode: "FR_DEFAULT",
      category: VehicleCategory.BERLINE,
      baseFareCents: 180,
      perKmCents: 120,
      perMinCents: 32,
      minFareCents: 1200,
      waitingMinCents: 45,
      freeWaitingMinutes: 3,
      cancellationFeeCents: 700,
      commissionRate: 0.07,
      bookingFeeHTCents: 40,
      maxSurge: 1.5,
      driverMinNetFareCents: 1100,
      driverMinNetPerKmCents: 110,
      driverMinNetPerMinCents: 28,
      transportVatRate: 0.10,
      platformVatRate: 0.20,
    },
    {
      zoneCode: "FR_DEFAULT",
      category: VehicleCategory.VAN,
      baseFareCents: 290,
      perKmCents: 160,
      perMinCents: 42,
      minFareCents: 1750,
      waitingMinCents: 55,
      freeWaitingMinutes: 5,
      cancellationFeeCents: 900,
      commissionRate: 0.07,
      bookingFeeHTCents: 40,
      maxSurge: 1.5,
      driverMinNetFareCents: 1600,
      driverMinNetPerKmCents: 145,
      driverMinNetPerMinCents: 36,
      transportVatRate: 0.10,
      platformVatRate: 0.20,
    },
  ];

  for (const rule of rules) {
    await prisma.pricingRule.upsert({
      where: {
        zoneCode_category: {
          zoneCode: rule.zoneCode,
          category: rule.category,
        },
      },
      update: rule,
      create: rule,
    });
  }

  console.log("Seed Kours exécuté avec succès.");
}

main()
  .catch((err) => {
    console.error("Erreur lors du seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
