import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, handleError, reply, requestJson, requireAccount, RequestError } from "@/lib/tn/http";
import { accountTarget, operatorTarget, publishLiveUpdates } from "@/lib/tn/live";
import { pilotDepartments } from "@/lib/tn/pilot-geography";
import { hashPassword, passwordMin } from "@/lib/tn/password";
import { assigned } from "@/lib/tn/model";

const id = z.string().uuid();
const bps = z.number().int().min(0).max(10_000).nullable();
const commands = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"), id: id.optional(), name: z.string().trim().min(2).max(120),
    siren: z.string().regex(/^\d{9}$/), revtcRef: z.string().trim().min(3).max(64),
    contact: z.string().trim().min(3).max(180), vatRegime: z.enum(["FRANCHISE_BASE", "ASSUJETTI_10"]),
    enabled: z.boolean(), monthlyTurnoverBps: bps, perRideBps: bps,
    departments: z.array(z.string().refine((code) => pilotDepartments.some((department) => department.code === code))).max(8),
  }),
  z.object({
    action: z.literal("createLogin"), operatorId: id, name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(passwordMin).max(128),
  }),
  z.object({ action: z.literal("assignDriver"), operatorId: id, driverId: id }),
]);

async function admin(request: NextRequest) {
  if ((await requireAccount(request)).role !== "ADMIN") throw new RequestError(403, "Accès réservé au Super Admin.");
}

export async function GET(request: NextRequest) {
  try {
    await admin(request);
    const [operators, drivers] = await Promise.all([
      db.vtcOperator.findMany({ include: { territories: { select: { code: true } } }, orderBy: { name: "asc" } }),
      db.vtcAccount.findMany({
        where: { role: "DRIVER", disabledAt: null },
        select: { id: true, name: true, plate: true, operatorId: true }, orderBy: { name: "asc" },
      }),
    ]);
    return reply({ operators, drivers, departments: pilotDepartments });
  } catch (error) { return handleError(error); }
}

export async function POST(request: NextRequest) {
  try {
    await admin(request);
    const parsed = commands.safeParse(await requestJson(request));
    if (!parsed.success) throw new RequestError(400, "Vérifiez les informations de l’exploitant.");
    const command = parsed.data;
    if (command.action === "save") {
      const { action, id: operatorId, departments, ...values } = command;
      await db.$transaction(async (tx) => {
        const operator = operatorId
          ? await tx.vtcOperator.update({ where: { id: operatorId }, data: values })
          : await tx.vtcOperator.create({ data: values });
        await tx.vtcTerritory.deleteMany({ where: { operatorId: operator.id } });
        await tx.vtcTerritory.createMany({ data: [...new Set(departments)].map((code) => ({ operatorId: operator.id, code })) });
        if (!operator.enabled) {
          await tx.vtcAccount.updateMany({ where: { operatorId: operator.id, role: "DRIVER" }, data: { online: false } });
          await tx.vtcSession.deleteMany({ where: { account: { operatorId: operator.id, role: "OPERATOR" } } });
        }
      });
    } else if (command.action === "createLogin") {
      const { name, email, password, operatorId } = command;
      await db.vtcAccount.create({ data: { name, email, operatorId, role: "OPERATOR", passwordHash: await hashPassword(password) } });
    } else {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "VtcAccount" WHERE id = ${command.driverId} FOR NO KEY UPDATE`;
        const active = await tx.vtcTrip.findMany({
          where: { driverId: command.driverId, status: { in: ["ACCEPTED", "DRIVER_EN_ROUTE", "DRIVER_ARRIVED", "IN_PROGRESS"] } },
          select: { status: true },
        });
        if (active.some(({ status }) => assigned(status))) throw new RequestError(409, "Ce chauffeur a une course en cours.");
        const result = await tx.vtcAccount.updateMany({
          where: { id: command.driverId, role: "DRIVER", disabledAt: null },
          data: { operatorId: command.operatorId, online: false, latitude: null, longitude: null, accuracyM: null, locationAt: null },
        });
        if (!result.count) throw new RequestError(404, "Chauffeur introuvable.");
      });
      await publishLiveUpdates(new Set([accountTarget(command.driverId), operatorTarget(command.operatorId), "admins"]));
    }
    return reply({ ok: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return reply({ error: "Ce SIREN, ce département ou cette adresse appartient déjà à un autre compte." }, 409);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2003" || error.code === "P2025")) {
      return reply({ error: "Exploitant introuvable." }, 404);
    }
    return handleError(error);
  }
}
