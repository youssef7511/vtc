import { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { nativeOrigin } from "./origins";
import { PayloadTooLargeError, readBoundedJson, trustedClientIp } from "./request-limits";

const globalDb = globalThis as typeof globalThis & { koursVtcDb?: PrismaClient };
export const db = globalDb.koursVtcDb ??= new PrismaClient();
export const cookieName = "kours_fr_vtc_session";
export const nonceHash = (value: string) => createHash("sha256").update(value).digest("hex");

export function checkInvite(candidate: string | undefined, expected: string) {
  return timingSafeEqual(Buffer.from(nonceHash(candidate ?? ""), "hex"), Buffer.from(nonceHash(expected), "hex"));
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function isSiteOrigin(request: NextRequest, origin: string) {
  const configured = process.env.KOURS_SITE_ORIGIN;
  if (configured) return origin === configured;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get("host") ?? request.nextUrl.host;
    return parsed.origin === origin && parsed.host === host &&
      (parsed.protocol === "http:" || parsed.protocol === "https:");
  } catch {
    return false;
  }
}

export async function requestJson(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && !isSiteOrigin(request, origin) && !nativeOrigin(origin)) throw new RequestError(403, "Origine non autorisée.");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Format JSON requis.");
  }
  return readBoundedJson(request, 8192);
}

export function handleError(error: unknown) {
  if (error instanceof RequestError) return reply({ error: error.message }, error.status);
  if (error instanceof PayloadTooLargeError) return reply({ error: "Requête trop volumineuse." }, 413);
  if (error instanceof SyntaxError) return reply({ error: "Requête invalide." }, 400);
  console.error("Kours Vtc request failed", error instanceof Error ? error.name : "Unknown");
  return reply({ error: "Le service est momentanément indisponible." }, 503);
}

export async function consumeLimit(key: string, maximum: number, minutes: number) {
  const now = new Date();
  const until = new Date(now.getTime() + minutes * 60_000);
  const [limit] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "VtcAuthLimit" (id, count, "resetAt") VALUES (${key}, 1, ${until})
    ON CONFLICT (id) DO UPDATE SET
      count = CASE WHEN "VtcAuthLimit"."resetAt" <= ${now} THEN 1 ELSE "VtcAuthLimit".count + 1 END,
      "resetAt" = CASE WHEN "VtcAuthLimit"."resetAt" <= ${now} THEN ${until} ELSE "VtcAuthLimit"."resetAt" END
    RETURNING count`;
  if (limit.count > maximum) throw new RequestError(429, "Trop de demandes. Réessayez dans quelques minutes.");
}

export async function limitSessionAttempts(request: Request, email: string) {
  const ip = trustedClientIp(request, process.env.KOURS_TRUST_PROXY_IP === "1");
  await consumeLimit("session:global", 600, 1);
  if (ip) await consumeLimit(`session:ip:${nonceHash(ip)}`, 60, 5);
  await consumeLimit(nonceHash(email), 12, 15);
}

export function requestToken(request: NextRequest) {
  const bearer = request.headers.get("authorization")?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1];
  const token = bearer || request.cookies.get(cookieName)?.value;
  return token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? token : null;
}

export async function requireAccount(request: NextRequest) {
  const token = requestToken(request);
  if (!token) throw new RequestError(401, "Connectez-vous pour continuer.");
  const session = await db.vtcSession.findUnique({
    where: { tokenHash: nonceHash(token) },
    include: { account: { include: { operator: { select: { enabled: true } } } } },
  });
  if (!session || session.expiresAt <= new Date() || session.account.disabledAt) {
    throw new RequestError(401, "Votre session a expiré.");
  }
  const { operator, ...account } = session.account;
  if (account.role === "OPERATOR" && !operator?.enabled) throw new RequestError(403, "L’accès de cet exploitant est désactivé.");
  return account;
}
