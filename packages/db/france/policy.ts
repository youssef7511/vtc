import { PrismaClient } from "@prisma/client";
import { inactivityPolicyEnabled, sweepInactivity } from "../../../apps/web/lib/tn/inactivity";
import { closeLivePublisher, publishMaintenance } from "../../../apps/web/lib/tn/live";

const db = new PrismaClient();
async function main() {
  if (!inactivityPolicyEnabled()) {
    console.log("Règle d’inactivité désactivée.");
    return;
  }
  const suspended = await db.$transaction((tx) => sweepInactivity(tx, new Date()));
  await publishMaintenance([], suspended);
  console.log("Contrôle d’inactivité terminé.");
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name : "Échec du contrôle.");
  process.exitCode = 1;
}).finally(() => {
  closeLivePublisher();
  return db.$disconnect();
});
