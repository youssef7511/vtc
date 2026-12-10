import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkInvite, cookieName, db, handleError, limitSessionAttempts, nonceHash, reply, requestJson, requestToken, requireAccount, RequestError } from "@/lib/tn/http";
import { checkPassword, hashPassword, passwordMin } from "@/lib/tn/password";
import { vehicleClasses } from "@/lib/tn/model";
import { publishLiveUpdates } from "@/lib/tn/live";

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(passwordMin).max(128),
  client: z.literal("native").optional(),
});
const schema = z.discriminatedUnion("action", [
  credentials.extend({ action: z.literal("login"), role: z.enum(["PASSENGER", "DRIVER", "ADMIN", "OPERATOR"]).optional() }),
  credentials.extend({
    action: z.literal("register"), name: z.string().trim().min(2).max(80),
    role: z.enum(["PASSENGER", "DRIVER"]), invite: z.string().max(128).optional(),
    permitRef: z.string().trim().min(3).max(64).optional(),
    vehicle: z.string().trim().min(2).max(72).optional(),
    vehicleClass: z.enum(vehicleClasses).optional(),
    plate: z.string().trim().min(3).max(24).optional(),
    phone: z.string().trim().regex(/^\+?[0-9 .()-]{8,24}$/).optional(),
  }),
  z.object({ action: z.literal("logout") }),
]);

export async function GET(request: NextRequest) {
  try {
    const { id, role, name } = await requireAccount(request);
    return reply({ account: { id, role, name } });
  } catch (error) { return handleError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const parsed = schema.safeParse(await requestJson(request));
    if (!parsed.success) throw new RequestError(400, "Vérifiez les champs. Mot de passe d’au moins 12 caractères.");
    const data = parsed.data;
    if (data.action === "logout") {
      const token = requestToken(request);
      if (token) await db.vtcSession.deleteMany({ where: { tokenHash: nonceHash(token) } });
      const response = reply({ ok: true });
      response.cookies.set(cookieName, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax" });
      return response;
    }

    await limitSessionAttempts(request, data.email);
    let account;
    if (data.action === "register") {
      const expected = process.env.KOURS_INVITE_CODE;
      if ((expected && !checkInvite(data.invite, expected)) || (!expected && process.env.NODE_ENV === "production")) {
        throw new RequestError(403, "Un code d’invitation valide est requis.");
      }
      if (data.role === "DRIVER" && (!data.permitRef || !data.vehicle || !data.plate)) {
        throw new RequestError(400, "Renseignez l’autorisation, le véhicule et l’immatriculation.");
      }
      if (data.role === "PASSENGER" && !data.phone) throw new RequestError(400, "Indiquez votre téléphone pour le justificatif de réservation.");
      account = await db.vtcAccount.create({
        data: {
          email: data.email, name: data.name, role: data.role, passwordHash: await hashPassword(data.password), phone: data.phone,
          permitRef: data.role === "DRIVER" ? data.permitRef : undefined,
          vehicle: data.role === "DRIVER" ? data.vehicle : undefined,
          vehicleClass: data.role === "DRIVER" ? data.vehicleClass : undefined,
          plate: data.role === "DRIVER" ? data.plate : undefined,
        },
      });
    } else {
      account = await db.vtcAccount.findUnique({ where: { email: data.email }, include: { operator: { select: { enabled: true } } } });
      if (!(await checkPassword(data.password, account?.passwordHash)) || !account || account.disabledAt) {
        throw new RequestError(401, "Identifiants invalides.");
      }
      if (data.role && account.role !== data.role) {
        throw new RequestError(403, "Connectez-vous depuis l’espace associé à votre compte.");
      }
      if (account.role === "OPERATOR" && !account.operator?.enabled) throw new RequestError(403, "L’accès de cet exploitant est désactivé.");
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
    await db.vtcSession.create({ data: { tokenHash: nonceHash(token), accountId: account.id, expiresAt } });
    if (data.action === "register" && account.role === "DRIVER") await publishLiveUpdates(new Set(["admins"]));
    const response = reply({
      account: { id: account.id, role: account.role, name: account.name },
      ...(data.client === "native" ? { token } : {}),
    }, data.action === "register" ? 201 : 200);
    if (data.client === "native") return response;
    response.cookies.set(cookieName, token, {
      path: "/", httpOnly: true, sameSite: "lax", expires: expiresAt,
      secure: (process.env.KOURS_SITE_ORIGIN || request.nextUrl.origin).startsWith("https:"),
    });
    return response;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return reply({ error: "Un compte utilise déjà cette adresse." }, 409);
    }
    return handleError(error);
  }
}
