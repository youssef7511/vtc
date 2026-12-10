import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import { PrismaClient, DriverAvailability } from "@prisma/client";
import { evaluateDriverCompliance } from "@kours/compliance";
import { verifiedLegacyAccount } from "../../web/lib/auth";

if (process.env.KOURS_ENABLE_LEGACY_WS !== "1") throw new Error("Le WebSocket archivé est désactivé.");

const PORT = Number(process.env.WS_PORT ?? 4000);
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

const prisma = new PrismaClient();
const pubClient = new Redis(REDIS_URL);
const subClient = pubClient.duplicate();

const io = new Server(PORT, {
  maxHttpBufferSize: 8192,
  cors: {
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
    credentials: true,
  },
});

io.adapter(createAdapter(pubClient, subClient));

io.use(async (socket, next) => {
  try {
    const token: unknown = socket.handshake.auth?.token;
    const account = typeof token === "string" && await verifiedLegacyAccount(token);
    if (!account || (account.role !== "PASSENGER" && account.role !== "DRIVER")) return next(new Error("UNAUTHENTICATED"));
    socket.data.account = account;
    next();
  } catch {
    next(new Error("UNAUTHENTICATED"));
  }
});

const activeRideStates = ["ACCEPTED", "DRIVER_EN_ROUTE", "DRIVER_ARRIVED", "IN_PROGRESS"] as const;

async function assertDriverCanOperate(driverId: string): Promise<{ ok: boolean; reasons: string[] }> {
  const driver = await prisma.driverProfile.findUnique({
    where: { id: driverId },
    include: { documents: true },
  });

  if (!driver || driver.suspendAfterRide) {
    return { ok: false, reasons: ["DRIVER_SUSPENDED_OR_MISSING"] };
  }

  const evalRes = evaluateDriverCompliance(
    {
      status: driver.status,
      stripeOnboardingDone: driver.stripeOnboardingDone,
      nextAnnualAuditDueAt: driver.nextAnnualAuditDueAt,
      documents: driver.documents,
    },
    new Date(),
  );

  return { ok: evalRes.isCompliant, reasons: evalRes.reasons };
}

io.on("connection", (socket) => {
  const { role, userId, driverId } = socket.data.account as NonNullable<Awaited<ReturnType<typeof verifiedLegacyAccount>>>;
  const timeout = setTimeout(() => socket.disconnect(true), 60_000);
  socket.once("disconnect", () => clearTimeout(timeout));
  function protect<Args extends unknown[]>(handler: (...args: Args) => Promise<void>) {
    return (...args: Args) => void handler(...args).catch(() => socket.disconnect(true));
  }

  if (role === "DRIVER" && driverId) {
    socket.join(`driver:${driverId}`);

    socket.on("driver:goOnline", protect(async (ack?: (res: { ok: boolean; reasons?: string[] }) => void) => {
      const check = await assertDriverCanOperate(driverId);
      if (!check.ok) {
        await prisma.driverProfile.updateMany({
          where: { id: driverId },
          data: { availability: DriverAvailability.OFFLINE },
        });
        if (typeof ack === "function") ack({ ok: false, reasons: check.reasons });
        return;
      }

      await prisma.driverProfile.update({
        where: { id: driverId },
        data: { availability: DriverAvailability.ONLINE },
      });
      if (typeof ack === "function") ack({ ok: true });
    }));

    socket.on("driver:goOffline", protect(async (ack?: (res: { ok: boolean }) => void) => {
      await prisma.driverProfile.update({
        where: { id: driverId },
        data: { availability: DriverAvailability.OFFLINE },
      });
      if (typeof ack === "function") ack({ ok: true });
    }));

    socket.on(
      "driver:location",
      protect(async (payload: { lat: number; lng: number; rideId?: string }) => {
        if (
          typeof payload?.lat !== "number" ||
          typeof payload?.lng !== "number" ||
          !Number.isFinite(payload.lat) || Math.abs(payload.lat) > 90 ||
          !Number.isFinite(payload.lng) || Math.abs(payload.lng) > 180
        ) {
          return;
        }

        const rideId = payload.rideId;
        if (rideId !== undefined && (typeof rideId !== "string" || rideId.length > 128 ||
            !await prisma.ride.findFirst({ where: { id: rideId, driverId, status: { in: [...activeRideStates] } }, select: { id: true } }))) return;
        const check = await assertDriverCanOperate(driverId);
        if (!check.ok && !rideId) {
          socket.emit("driver:kycBlocked", { reasons: check.reasons });
          socket.disconnect(true);
          return;
        }

        await prisma.$executeRaw`
          UPDATE "DriverProfile"
          SET "lastLocation" = ST_SetSRID(ST_MakePoint(${payload.lng}, ${payload.lat}), 4326)::geography,
              "lastLocationAt" = now()
          WHERE id = ${driverId};
        `;

        if (rideId) {
          io.to(`ride:${rideId}`).emit("ride:driverLocation", {
            rideId,
            lat: payload.lat,
            lng: payload.lng,
            updatedAt: new Date().toISOString(),
          });
        }
      }),
    );
  }

  if (role === "PASSENGER") {
    socket.join(`passenger:${userId}`);
    socket.on("ride:join", protect(async (rideId: unknown) => {
      if (typeof rideId === "string" && rideId.length > 0 && rideId.length <= 128 &&
          await prisma.ride.findFirst({ where: { id: rideId, passengerId: userId, status: { in: [...activeRideStates] } }, select: { id: true } })) {
        socket.join(`ride:${rideId}`);
      }
    }));
  }
});

console.log(`Serveur WebSocket Kours démarré sur le port ${PORT}`);
