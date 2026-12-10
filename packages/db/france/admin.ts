import { PrismaClient } from "@prisma/client";
import { hashPassword, passwordMin } from "../../../apps/web/lib/tn/password";

const db = new PrismaClient();
async function main() {
  const email = process.env.KOURS_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.KOURS_ADMIN_PASSWORD;
  if (!email || !password || password.length < passwordMin) {
    throw new Error("Configurez KOURS_ADMIN_EMAIL et un KOURS_ADMIN_PASSWORD d’au moins 12 caractères.");
  }
  const account = await db.vtcAccount.upsert({
    where: { email },
    update: {},
    create: { email, name: "Opérations Kours", role: "ADMIN", passwordHash: await hashPassword(password) },
    select: { role: true },
  });
  if (account.role !== "ADMIN") throw new Error("Cette adresse correspond déjà à un compte non administrateur.");
  console.log("Compte opérations configuré.");
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Échec de la création du compte.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
