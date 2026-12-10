import Redis from "ioredis";
import type { VtcRole } from "@prisma/client";

export type LiveTarget = "everyone" | "admins" | "drivers" | `account:${string}` | `operator:${string}`;
export const accountTarget = (accountId: string): LiveTarget => `account:${accountId}`;
export const operatorTarget = (operatorId: string): LiveTarget => `operator:${operatorId}`;

export function publishMaintenance(expiredRiders: string[], suspendedDrivers: string[]) {
  const targets = new Set<LiveTarget>([...expiredRiders, ...suspendedDrivers].map(accountTarget));
  if (targets.size) targets.add("admins");
  if (expiredRiders.length) targets.add("drivers");
  return publishLiveUpdates(targets);
}

type Listener = () => void;
type Subscription = { redis: Redis; ready: Promise<void>; listeners: Map<LiveTarget, Set<Listener>> };
const state = globalThis as typeof globalThis & { koursLivePublisher?: Redis; koursLiveSubscription?: Subscription };
const channel = process.env.KOURS_LIVE_CHANNEL || "kours:fr:vtc:live";

const liveCounts = new Map<string, number>();
let liveTotal = 0;

export function reserveLiveSlot(accountId: string): (() => void) | null {
  const count = liveCounts.get(accountId) ?? 0;
  if (count >= 6 || liveTotal >= 512) return null;
  liveCounts.set(accountId, count + 1);
  liveTotal++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = liveCounts.get(accountId) ?? 1;
    if (current === 1) liveCounts.delete(accountId);
    else liveCounts.set(accountId, current - 1);
    liveTotal--;
  };
}

function connectRedis(url: string) {
  const redis = new Redis(url, { connectTimeout: 1500, commandTimeout: 1000, maxRetriesPerRequest: 1 });
  redis.on("error", () => {});
  return redis;
}

export async function publishLiveUpdates(targets: ReadonlySet<LiveTarget>) {
  const url = process.env.KOURS_REDIS_URL;
  if (!url || !targets.size) return;
  try {
    const redis = state.koursLivePublisher ??= connectRedis(url);
    await redis.publish(channel, JSON.stringify([...targets]));
  } catch {
    // State is committed in PostgreSQL. The clients also refresh through REST.
  }
}

export function closeLivePublisher() {
  state.koursLivePublisher?.disconnect();
  delete state.koursLivePublisher;
}

function openSubscription(url: string): Subscription {
  const redis = connectRedis(url);
  const listeners = new Map<LiveTarget, Set<Listener>>();
  redis.on("message", (name, message) => {
    if (name !== channel) return;
    let targets: unknown;
    try { targets = JSON.parse(message); } catch { return; }
    if (!Array.isArray(targets)) return;
    const callbacks = new Set<Listener>();
    for (const target of targets) {
      for (const callback of listeners.get(target) ?? []) callbacks.add(callback);
    }
    for (const callback of callbacks) callback();
  });
  const ready = redis.subscribe(channel).then(() => {}, (error: unknown) => {
    redis.disconnect();
    delete state.koursLiveSubscription;
    throw error;
  });
  return { redis, ready, listeners };
}

export async function subscribeLiveUpdates(account: { id: string; role: VtcRole; operatorId: string | null }, callback: Listener) {
  const url = process.env.KOURS_REDIS_URL;
  if (!url) throw new Error("Redis is unavailable");
  const subscription = state.koursLiveSubscription ??= openSubscription(url);
  await subscription.ready;
  if (subscription.redis.status !== "ready") throw new Error("Redis is reconnecting");
  const targets: LiveTarget[] = ["everyone", accountTarget(account.id)];
  if (account.role === "ADMIN") targets.push("admins");
  if (account.role === "DRIVER") targets.push("drivers");
  if (account.role === "OPERATOR" && account.operatorId) targets.push(operatorTarget(account.operatorId));
  for (const target of targets) {
    let listeners = subscription.listeners.get(target);
    if (!listeners) subscription.listeners.set(target, listeners = new Set());
    listeners.add(callback);
  }
  return () => {
    for (const target of targets) {
      const listeners = subscription.listeners.get(target);
      listeners?.delete(callback);
      if (!listeners?.size) subscription.listeners.delete(target);
    }
  };
}
