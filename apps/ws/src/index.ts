import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import { PrismaClient, DriverAvailability } from "@prisma/client";
import { evaluateDriverCompliance } from "@kours/compliance";

const PORT = Number(process.env.WS_PORT ?? 4000);
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

const prisma = new PrismaClient();
const pubClient = new Redis(REDIS_URL);
const subClient = pubClient.duplicate();

const io = new Server(PORT, {
  cors: {
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
    credentials: true,
  },
});

io.adapter(createAdapter(pubClient, subClient));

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
  const role = String(socket.handshake.auth?.role ?? "");
  const userId = String(socket.handshake.auth?.userId ?? "");
  const driverId = socket.handshake.auth?.driverId ? String(socket.handshake.auth.driverId) : null;

  if (!userId || !role) {
    socket.disconnect(true);
    return;
  }

  if (role === "DRIVER" && driverId) {
    socket.join(`driver:${driverId}`);

    socket.on("driver:goOnline", async (ack?: (res: { ok: boolean; reasons?: string[] }) => void) => {
      const check = await assertDriverCanOperate(driverId);
      if (!check.ok) {
        await prisma.driverProfile.updateMany({
          where: { id: driverId },
          data: { availability: DriverAvailability.OFFLINE },
        });
        ack?.({ ok: false, reasons: check.reasons });
        return;
      }

      await prisma.driverProfile.update({
        where: { id: driverId },
        data: { availability: DriverAvailability.ONLINE },
      });
      ack?.({ ok: true });
    });

    socket.on("driver:goOffline", async (ack?: (res: { ok: boolean }) => void) => {
      await prisma.driverProfile.update({
        where: { id: driverId },
        data: { availability: DriverAvailability.OFFLINE },
      });
      ack?.({ ok: true });
    });

    socket.on(
      "driver:location",
      async (payload: { lat: number; lng: number; rideId?: string }) => {
        if (
          typeof payload?.lat !== "number" ||
          typeof payload?.lng !== "number" ||
          Number.isNaN(payload.lat) ||
          Number.isNaN(payload.lng)
        ) {
          return;
        }

        const check = await assertDriverCanOperate(driverId);
        if (!check.ok && !payload.rideId) {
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

        if (payload.rideId) {
          io.to(`ride:${payload.rideId}`).emit("ride:driverLocation", {
            rideId: payload.rideId,
            lat: payload.lat,
            lng: payload.lng,
            updatedAt: new Date().toISOString(),
          });
        }
      },
    );
  }

  if (role === "PASSENGER") {
    socket.join(`passenger:${userId}`);
    socket.on("ride:join", (rideId: string) => {
      if (typeof rideId === "string" && rideId.length > 0) {
        socket.join(`ride:${rideId}`);
      }
    });
  }
});

console.log(`Serveur WebSocket Kours démarré sur le port ${PORT}`);
