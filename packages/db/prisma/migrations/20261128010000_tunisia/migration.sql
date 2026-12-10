-- CreateTable
CREATE TABLE "TunisiaAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),
    "permitRef" TEXT,
    "vehicle" TEXT,
    "plate" TEXT,
    "approvedAt" TIMESTAMP(3),
    "online" BOOLEAN NOT NULL DEFAULT false,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,
    "locationAt" TIMESTAMP(3),

    CONSTRAINT "TunisiaAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TunisiaSession" (
    "tokenHash" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TunisiaSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "TunisiaAuthLimit" (
    "id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TunisiaAuthLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TunisiaTrip" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "driverId" TEXT,
    "status" "RideStatus" NOT NULL DEFAULT 'SEARCHING',
    "pickup" TEXT NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "dropoff" TEXT NOT NULL,
    "dropoffLat" DOUBLE PRECISION NOT NULL,
    "dropoffLng" DOUBLE PRECISION NOT NULL,
    "pin" TEXT NOT NULL,
    "pinAttempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TunisiaTrip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TunisiaDecline" (
    "tripId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,

    CONSTRAINT "TunisiaDecline_pkey" PRIMARY KEY ("tripId","driverId")
);

-- CreateTable
CREATE TABLE "TunisiaEvent" (
    "id" TEXT NOT NULL,
    "tripId" TEXT,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TunisiaEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TunisiaSettings" (
    "id" INTEGER NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TunisiaSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TunisiaAccount_email_key" ON "TunisiaAccount"("email");

-- CreateIndex
CREATE INDEX "TunisiaAccount_role_online_locationAt_idx" ON "TunisiaAccount"("role", "online", "locationAt");

-- CreateIndex
CREATE INDEX "TunisiaSession_accountId_idx" ON "TunisiaSession"("accountId");

-- CreateIndex
CREATE INDEX "TunisiaSession_expiresAt_idx" ON "TunisiaSession"("expiresAt");

-- CreateIndex
CREATE INDEX "TunisiaAuthLimit_resetAt_idx" ON "TunisiaAuthLimit"("resetAt");

-- CreateIndex
CREATE INDEX "TunisiaTrip_status_expiresAt_idx" ON "TunisiaTrip"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "TunisiaTrip_driverId_status_idx" ON "TunisiaTrip"("driverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TunisiaTrip_riderId_requestId_key" ON "TunisiaTrip"("riderId", "requestId");

-- CreateIndex
CREATE INDEX "TunisiaEvent_tripId_createdAt_idx" ON "TunisiaEvent"("tripId", "createdAt");

-- AddForeignKey
ALTER TABLE "TunisiaSession" ADD CONSTRAINT "TunisiaSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TunisiaAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaTrip" ADD CONSTRAINT "TunisiaTrip_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "TunisiaAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaTrip" ADD CONSTRAINT "TunisiaTrip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "TunisiaAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaDecline" ADD CONSTRAINT "TunisiaDecline_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "TunisiaTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaDecline" ADD CONSTRAINT "TunisiaDecline_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "TunisiaAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaEvent" ADD CONSTRAINT "TunisiaEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "TunisiaTrip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TunisiaEvent" ADD CONSTRAINT "TunisiaEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "TunisiaAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;


CREATE UNIQUE INDEX "TunisiaTrip_one_open_rider" ON "TunisiaTrip" ("riderId") WHERE status IN ('SEARCHING', 'ACCEPTED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED', 'IN_PROGRESS');
CREATE UNIQUE INDEX "TunisiaTrip_one_active_driver" ON "TunisiaTrip" ("driverId") WHERE status IN ('ACCEPTED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED', 'IN_PROGRESS');
INSERT INTO "TunisiaSettings" (id) VALUES (1);
