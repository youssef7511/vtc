import { NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { UserRole } from "@prisma/client";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? "kours_dev_secret_change_in_production_32chars",
);

export interface SessionPayload {
  userId: string;
  role: UserRole;
  driverId?: string | null;
}

export async function signAccessToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(JWT_SECRET);
}

export async function verifyAccessToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return {
      userId: String(payload.userId),
      role: payload.role as UserRole,
      driverId: payload.driverId ? String(payload.driverId) : null,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: UserRole[],
): Promise<SessionPayload> {
  const token =
    req.cookies.get("kours_access_token")?.value ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!token) {
    throw new AuthError("UNAUTHENTICATED", 401);
  }

  const session = await verifyAccessToken(token);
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
