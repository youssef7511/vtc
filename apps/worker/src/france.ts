import { PrismaClient } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { sweepInactivity } from "../../web/lib/tn/inactivity";
import { expireTrips } from "../../web/lib/tn/maintenance";
import { closeLivePublisher, publishMaintenance } from "../../web/lib/tn/live";

const queueName = "kours-vtc-maintenance";
const heartbeat = "kours:fr:vtc:worker:alive";
const schedules = [
  { name: "expire-trips", every: 15_000 },
  { name: "maintain-accounts", every: 15 * 60_000 },
] as const;

async function check(url: string) {
  const redis = new Redis(url, { connectTimeout: 2000, commandTimeout: 2000, maxRetriesPerRequest: 1 });
  redis.on("error", () => {});
  try {
    process.exitCode = await redis.exists(heartbeat) === 1 ? 0 : 1;
    if (process.exitCode === 0) console.log("Worker Kours actif.");
  } finally {
    redis.disconnect();
  }
}

async function run(redisUrl: string) {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.KOURS_DATABASE_HOST) databaseUrl.hostname = process.env.KOURS_DATABASE_HOST;
  if (process.env.KOURS_DATABASE_PORT) databaseUrl.port = process.env.KOURS_DATABASE_PORT;
  const db = new PrismaClient({ datasourceUrl: databaseUrl.href });
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on("error", () => {});
  const queue = new Queue(queueName, { connection });
  queue.on("error", (error) => console.error("Planification Kours", error.name));
  const worker = new Worker(queueName, async (job) => {
    const now = new Date();
    if (job.name === "expire-trips") {
      const expired = await db.$transaction((tx) => expireTrips(tx, now));
      await publishMaintenance(expired, []);
      await connection.set(heartbeat, "1", "EX", 75);
      return { expired: expired.length };
    }
    if (job.name === "maintain-accounts") {
      const suspended = await db.$transaction((tx) => sweepInactivity(tx, now));
      await publishMaintenance([], suspended);
      const [sessions, limits] = await Promise.all([
        db.vtcSession.deleteMany({ where: { expiresAt: { lte: now } } }),
        db.vtcAuthLimit.deleteMany({ where: { resetAt: { lte: now } } }),
      ]);
      return { sessions: sessions.count, limits: limits.count };
    }
    throw new Error("Tâche Kours inconnue.");
  }, { connection, autorun: false });
  worker.on("error", (error) => console.error("Worker Kours", error.name));
  worker.on("failed", (job, error) => console.error("Tâche Kours échouée", job?.name, error.name));

  let running = false;
  let stopping = false;
  const stop = () => {
    stopping = true;
    if (running) void worker.close().catch((error: Error) => console.error("Arrêt worker Kours", error.name));
    else connection.disconnect();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  try {
    await db.vtcSettings.findUniqueOrThrow({ where: { id: 1 }, select: { id: true } });
    for (const { name, every } of schedules) {
      await queue.upsertJobScheduler(name, { every }, { name, opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      } });
    }
    if (!stopping) {
      running = true;
      console.log("Worker Kours prêt.");
      await worker.run();
    }
  } catch (error) {
    if (!stopping) throw error;
  } finally {
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
    try {
      await worker.close();
      await queue.close();
    } finally {
      connection.disconnect();
      closeLivePublisher();
      await db.$disconnect();
    }
  }
}

async function main() {
  const redisUrl = process.env.KOURS_REDIS_URL;
  if (!redisUrl) {
    console.error("KOURS_REDIS_URL est requis.");
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--check")) await check(redisUrl);
  else await run(redisUrl);
}

main().catch((error: unknown) => {
  console.error("Worker Kours indisponible", error instanceof Error ? error.name : "Erreur inconnue");
  process.exitCode = 1;
});
