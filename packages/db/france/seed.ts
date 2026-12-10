import { PrismaClient } from "@prisma/client";
import { hashPassword, passwordMin } from "../../../apps/web/lib/tn/password";

const database = new URL(process.env.DATABASE_URL ?? "");
const password = process.env.KOURS_TEST_PASSWORD ?? "";
if (!/^\/kours_fr_vtc(?:_test_[a-z0-9]+)?$/.test(database.pathname) || process.env.KOURS_VTC_TEST_MODE !== "1" ||
    !["127.0.0.1", "localhost"].includes(database.hostname) || password.length < passwordMin) {
  throw new Error("Configurez KOURS_TEST_PASSWORD dans l’environnement local France.");
}

const db = new PrismaClient();
async function main() {
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    for (const entry of [
      { name: "Exploitant Paris Démo", siren: "000000075", code: ["75", "77", "93", "94"], suffix: "paris", vatRegime: "ASSUJETTI_10" as const },
      { name: "Exploitant Ouest Démo", siren: "000000092", code: ["78", "91", "92", "95"], suffix: "ouest", vatRegime: "FRANCHISE_BASE" as const },
    ]) {
      const operator = await tx.vtcOperator.upsert({
        where: { siren: entry.siren }, update: {},
        create: { name: entry.name, siren: entry.siren, revtcRef: "DEMO-" + entry.suffix, contact: "demo@kours-fr.example.test", vatRegime: entry.vatRegime },
      });
      await tx.vtcTerritory.createMany({ data: entry.code.map((code) => ({ code, operatorId: operator.id })), skipDuplicates: true });
      const email = `franchise.${entry.suffix}@kours-fr.example.test`;
      await tx.vtcAccount.upsert({
        where: { email }, update: {}, create: { email, passwordHash, name: entry.name, role: "OPERATOR", operatorId: operator.id },
      });
      for (const vehicleClass of ["CLASSIC", "VAN"] as const) {
        const email = `chauffeur.${entry.suffix}.${vehicleClass.toLowerCase()}@kours-fr.example.test`;
        await tx.vtcAccount.upsert({
          where: { email }, update: {}, create: {
            email, name: `Chauffeur ${entry.suffix} ${vehicleClass}`, passwordHash, role: "DRIVER", operatorId: operator.id,
            approvedAt: new Date(), vehicleClass, acceptedPayments: ["CASH", "CARD"], permitRef: "DEMO-VTC",
            vehicle: vehicleClass === "VAN" ? "Van de test" : "Citadine de test", plate: "DEMO-" + vehicleClass,
          },
        });
      }
    }
    const email = "passager@kours-fr.example.test";
    await tx.vtcAccount.upsert({
      where: { email }, update: {}, create: { email, role: "PASSENGER", name: "Passager Démo", passwordHash, phone: "+33600000000" },
    });
  });
  console.log("Comptes et exploitants de test France prêts.");
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Configuration de démonstration impossible.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
