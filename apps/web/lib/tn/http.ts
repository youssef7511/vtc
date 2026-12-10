import { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { nativeOrigin } from "./origins";

const globalDb = globalThis as typeof globalThis & { koursVtcDb?: PrismaClient };
export const db = globalDb.koursVtcDb ??= new PrismaClient();
export const cookieName = "kours_fr_vtc_session";
export const nonceHash = (value: string) => createHash("sha256").update(value).digest("hex");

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
  if (Number(request.headers.get("content-length")) > 8192) throw new RequestError(413, "Requête trop volumineuse.");
  const text = await request.text();
  if (text.length > 8192) throw new RequestError(413, "Requête trop volumineuse.");
  return JSON.parse(text) as unknown;
}

export function handleError(error: unknown) {
  if (error instanceof RequestError) return reply({ error: error.message }, error.status);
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
    include: { account: true },
  });
  if (!session || session.expiresAt <= new Date() || session.account.disabledAt) {
    throw new RequestError(401, "Votre session a expiré.");
  }
  return session.account;
}
