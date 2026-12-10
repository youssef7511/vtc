import type { NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { UserRole } from "@prisma/client";
import { db } from "./tn/http";

export interface SessionPayload {
  userId: string;
  role: UserRole;
  driverId?: string | null;
}

function signingKey() {
  const value = process.env.JWT_SECRET;
  if (!value || Buffer.byteLength(value) < 32 || /change.?me|kours_dev_|change_in_production/i.test(value)) {
    throw new AuthError("AUTH_NOT_CONFIGURED", 503);
  }
  return new TextEncoder().encode(value);
}

export async function signAccessToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(signingKey());
}

export async function verifyAccessToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"], requiredClaims: ["exp", "userId", "role"] });
    if (typeof payload.userId !== "string" || !payload.userId || payload.userId.length > 128 ||
        !Object.values(UserRole).some((role) => role === payload.role)) return null;
    return {
      userId: payload.userId,
      role: payload.role as UserRole,
      driverId: typeof payload.driverId === "string" ? payload.driverId : null,
    };
  } catch {
    return null;
  }
}

export async function verifiedLegacyAccount(token: string): Promise<SessionPayload | null> {
  if (token.length > 4096) return null;
  const claims = await verifyAccessToken(token);
  if (!claims) return null;
  const user = await db.user.findUnique({
    where: { id: claims.userId },
    select: { id: true, isActive: true, role: true, driverProfile: { select: { id: true } } },
  });
  if (!user?.isActive || user.role !== claims.role) return null;
  return { userId: user.id, role: user.role, driverId: user.driverProfile?.id ?? null };
}

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: UserRole[],
): Promise<SessionPayload> {
  if (process.env.KOURS_ENABLE_LEGACY_FRANCE !== "1") throw new AuthError("NOT_FOUND", 404);
  const token =
    req.cookies.get("kours_access_token")?.value ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!token) {
    throw new AuthError("UNAUTHENTICATED", 401);
  }

  const session = await verifiedLegacyAccount(token);
  if (!session) {
    throw new AuthError("INVALID_TOKEN", 401);
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new AuthError("FORBIDDEN", 403);
  }

  return session;
}

export class AuthError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}
