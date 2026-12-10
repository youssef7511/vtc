-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "postgis";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('PASSENGER', 'DRIVER', 'ADMIN');

-- CreateEnum
CREATE TYPE "VehicleCategory" AS ENUM ('ECO', 'BERLINE', 'VAN');

-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('PENDING_KYC', 'ACTIVE', 'PENDING_ANNUAL_REVIEW', 'SUSPENDED_EXPIRED_DOCS', 'SUSPENDED_MANUAL');

-- CreateEnum
CREATE TYPE "DriverAvailability" AS ENUM ('OFFLINE', 'ONLINE', 'BUSY');

-- CreateEnum
CREATE TYPE "VatRegime" AS ENUM ('FRANCHISE_BASE', 'ASSUJETTI_10');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('CARTE_VTC', 'PERMIS_CONDUIRE', 'ATTESTATION_EVTC', 'ASSURANCE_RC_CIRCULATION', 'ASSURANCE_RC_PRO', 'CARTE_GRISE', 'CONTROLE_TECHNIQUE', 'KBIS_SIRENE');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADED', 'OCR_DONE', 'OCR_FLAGGED', 'VALIDATED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RideStatus" AS ENUM ('DRAFT', 'PREAUTH_PENDING', 'PAYMENT_FAILED', 'SEARCHING', 'NO_DRIVER_FOUND', 'ACCEPTED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'PAID', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_ADMIN');

-- CreateEnum
CREATE TYPE "RideOfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('PUSH', 'EMAIL', 'SMS');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('CLIENT_RECEIPT', 'DRIVER_COMMISSION');

-- CreateEnum
CREATE TYPE "VtcPaymentMethod" AS ENUM ('CASH', 'CARD');

-- CreateEnum
CREATE TYPE "VtcVehicleClass" AS ENUM ('CLASSIC', 'VAN');

-- CreateEnum
CREATE TYPE "VtcRole" AS ENUM ('PASSENGER', 'DRIVER', 'ADMIN', 'OPERATOR');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'PASSENGER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "DriverStatus" NOT NULL DEFAULT 'PENDING_KYC',
    "availability" "DriverAvailability" NOT NULL DEFAULT 'OFFLINE',
    "vatRegime" "VatRegime" NOT NULL DEFAULT 'FRANCHISE_BASE',
    "stripeAccountId" TEXT,
    "stripeOnboardingDone" BOOLEAN NOT NULL DEFAULT false,
    "suspendAfterRide" BOOLEAN NOT NULL DEFAULT false,
    "suspensionReason" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAnnualAuditAt" TIMESTAMP(3),
    "nextAnnualAuditDueAt" TIMESTAMP(3),
    "lastLocation" geometry(Point, 4326),
    "lastLocationAt" TIMESTAMP(3),
    "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "category" "VehicleCategory" NOT NULL DEFAULT 'ECO',
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverDocument" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "s3Key" TEXT NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "ocrExtractedData" JSONB,
    "ocrConfidence" DOUBLE PRECISION,
    "ocrFlags" JSONB,
    "rejectionReason" TEXT,
    "validatedById" TEXT,
    "validatedAt" TIMESTAMP(3),
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnualAudit" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "auditYear" INTEGER NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnualAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KycReminder" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "daysLeft" INTEGER NOT NULL,
    "targetDate" DATE NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KycReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PricingRule" (
    "id" TEXT NOT NULL,
    "zoneCode" TEXT NOT NULL DEFAULT 'FR_DEFAULT',
    "category" "VehicleCategory" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "baseFareCents" INTEGER NOT NULL,
    "perKmCents" INTEGER NOT NULL,
    "perMinCents" INTEGER NOT NULL,
    "minFareCents" INTEGER NOT NULL,
    "waitingMinCents" INTEGER NOT NULL DEFAULT 35,
    "freeWaitingMinutes" INTEGER NOT NULL DEFAULT 3,
    "cancellationFeeCents" INTEGER NOT NULL DEFAULT 500,
    "commissionRate" DOUBLE PRECISION NOT NULL,
    "bookingFeeHTCents" INTEGER NOT NULL,
    "maxSurge" DOUBLE PRECISION NOT NULL,
    "driverMinNetFareCents" INTEGER NOT NULL,
    "driverMinNetPerKmCents" INTEGER NOT NULL,
    "driverMinNetPerMinCents" INTEGER NOT NULL,
    "transportVatRate" DOUBLE PRECISION NOT NULL DEFAULT 0.10,
    "platformVatRate" DOUBLE PRECISION NOT NULL DEFAULT 0.20,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ride" (
    "id" TEXT NOT NULL,
    "passengerId" TEXT NOT NULL,
    "driverId" TEXT,
    "vehicleId" TEXT,
    "category" "VehicleCategory" NOT NULL,
    "status" "RideStatus" NOT NULL DEFAULT 'DRAFT',
    "pinCode" TEXT NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "dropoffAddress" TEXT NOT NULL,
    "dropoffLat" DOUBLE PRECISION NOT NULL,
    "dropoffLng" DOUBLE PRECISION NOT NULL,
    "distanceKm" DOUBLE PRECISION NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "surgeMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "transportTTCCents" INTEGER NOT NULL,
    "transportHTCents" INTEGER NOT NULL,
    "transportVatAmountCents" INTEGER NOT NULL,
    "commissionHTCents" INTEGER NOT NULL,
    "bookingFeeHTCents" INTEGER NOT NULL,
    "platformVatAmountCents" INTEGER NOT NULL,
    "platformTotalTTCCents" INTEGER NOT NULL,
    "platformSubsidyCents" INTEGER NOT NULL DEFAULT 0,
    "clientTotalTTCCents" INTEGER NOT NULL,
    "driverNetEarningsCents" INTEGER NOT NULL,
    "stripeFeeCents" INTEGER,
    "stripePaymentIntentId" TEXT,
    "stripeChargeId" TEXT,
    "stripeTransferId" TEXT,
    "orderNumber" TEXT,
    "orderIssuedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RideOffer" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "status" "RideOfferStatus" NOT NULL DEFAULT 'PENDING',
    "distanceM" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RideOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RideEvent" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "fromState" "RideStatus",
    "toState" "RideStatus" NOT NULL,
    "actorId" TEXT,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RideEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "type" "InvoiceType" NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "s3Key" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StripeWebhookEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcOperator" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "siren" TEXT NOT NULL,
    "revtcRef" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "vatRegime" "VatRegime" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "monthlyTurnoverBps" INTEGER,
    "perRideBps" INTEGER,

    CONSTRAINT "VtcOperator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcTerritory" (
    "code" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,

    CONSTRAINT "VtcTerritory_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "VtcAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "VtcRole" NOT NULL,
    "phone" TEXT,
    "operatorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),
    "permitRef" TEXT,
    "vehicle" TEXT,
    "plate" TEXT,
    "vehicleClass" "VtcVehicleClass" NOT NULL DEFAULT 'CLASSIC',
    "approvedAt" TIMESTAMP(3),
    "online" BOOLEAN NOT NULL DEFAULT false,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,
    "locationAt" TIMESTAMP(3),
    "acceptedPayments" "VtcPaymentMethod"[] DEFAULT ARRAY[]::"VtcPaymentMethod"[],
    "lastDriverActivityAt" TIMESTAMP(3),
    "inactivitySuspendedUntil" TIMESTAMP(3),

    CONSTRAINT "VtcAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcSession" (
    "tokenHash" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VtcSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "VtcAuthLimit" (
    "id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VtcAuthLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcTrip" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "driverId" TEXT,
    "operatorId" TEXT NOT NULL,
    "pickupDepartment" TEXT NOT NULL,
    "bookingProof" JSONB NOT NULL,
    "sellerVatRegime" "VatRegime" NOT NULL,
    "status" "RideStatus" NOT NULL DEFAULT 'SEARCHING',
    "vehicleClass" "VtcVehicleClass" NOT NULL DEFAULT 'CLASSIC',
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
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "VtcTrip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcDecline" (
    "tripId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,

    CONSTRAINT "VtcDecline_pkey" PRIMARY KEY ("tripId","driverId")
);

-- CreateTable
CREATE TABLE "VtcEvent" (
    "id" TEXT NOT NULL,
    "tripId" TEXT,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VtcEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcSettings" (
    "id" INTEGER NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "passengerLocationEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "VtcSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VtcPayment" (
    "tripId" TEXT NOT NULL,
    "method" "VtcPaymentMethod" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "status" TEXT NOT NULL DEFAULT 'AWAITING_FARE',
    "amountCents" INTEGER,
    "amountHtCents" INTEGER,
    "vatCents" INTEGER,
    "vatBps" INTEGER,
    "commissionBps" INTEGER,
    "commissionCents" INTEGER,
    "fareVersion" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VtcPayment_pkey" PRIMARY KEY ("tripId")
);

-- CreateTable
CREATE TABLE "VtcContact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "VtcContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "DriverProfile_userId_key" ON "DriverProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DriverProfile_stripeAccountId_key" ON "DriverProfile"("stripeAccountId");

-- CreateIndex
CREATE INDEX "DriverProfile_status_availability_lastLocationAt_idx" ON "DriverProfile"("status", "availability", "lastLocationAt");

-- CreateIndex
CREATE INDEX "DriverProfile_lastLocation_idx" ON "DriverProfile" USING GIST ("lastLocation");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plate_key" ON "Vehicle"("plate");

-- CreateIndex
CREATE INDEX "DriverDocument_driverId_type_isCurrent_idx" ON "DriverDocument"("driverId", "type", "isCurrent");

-- CreateIndex
CREATE INDEX "DriverDocument_expiresAt_idx" ON "DriverDocument"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnnualAudit_driverId_auditYear_key" ON "AnnualAudit"("driverId", "auditYear");

-- CreateIndex
CREATE UNIQUE INDEX "KycReminder_driverId_daysLeft_targetDate_channel_key" ON "KycReminder"("driverId", "daysLeft", "targetDate", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "PricingRule_zoneCode_category_key" ON "PricingRule"("zoneCode", "category");

-- CreateIndex
CREATE UNIQUE INDEX "Ride_stripePaymentIntentId_key" ON "Ride"("stripePaymentIntentId");

-- CreateIndex
CREATE UNIQUE INDEX "Ride_orderNumber_key" ON "Ride"("orderNumber");

-- CreateIndex
CREATE INDEX "Ride_status_createdAt_idx" ON "Ride"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Ride_passengerId_createdAt_idx" ON "Ride"("passengerId", "createdAt");

-- CreateIndex
CREATE INDEX "Ride_driverId_status_idx" ON "Ride"("driverId", "status");

-- CreateIndex
CREATE INDEX "RideOffer_driverId_status_idx" ON "RideOffer"("driverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RideOffer_rideId_driverId_key" ON "RideOffer"("rideId", "driverId");

-- CreateIndex
CREATE INDEX "RideEvent_rideId_createdAt_idx" ON "RideEvent"("rideId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "VtcOperator_siren_key" ON "VtcOperator"("siren");

-- CreateIndex
CREATE INDEX "VtcTerritory_operatorId_idx" ON "VtcTerritory"("operatorId");

-- CreateIndex
CREATE UNIQUE INDEX "VtcAccount_email_key" ON "VtcAccount"("email");

-- CreateIndex
CREATE INDEX "VtcAccount_role_online_locationAt_idx" ON "VtcAccount"("role", "online", "locationAt");

-- CreateIndex
CREATE INDEX "VtcAccount_operatorId_role_idx" ON "VtcAccount"("operatorId", "role");

-- CreateIndex
CREATE INDEX "VtcSession_accountId_idx" ON "VtcSession"("accountId");

-- CreateIndex
CREATE INDEX "VtcSession_expiresAt_idx" ON "VtcSession"("expiresAt");

-- CreateIndex
CREATE INDEX "VtcAuthLimit_resetAt_idx" ON "VtcAuthLimit"("resetAt");

-- CreateIndex
CREATE INDEX "VtcTrip_status_expiresAt_idx" ON "VtcTrip"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "VtcTrip_driverId_status_idx" ON "VtcTrip"("driverId", "status");

-- CreateIndex
CREATE INDEX "VtcTrip_status_completedAt_id_idx" ON "VtcTrip"("status", "completedAt", "id");

-- CreateIndex
CREATE INDEX "VtcTrip_operatorId_status_completedAt_idx" ON "VtcTrip"("operatorId", "status", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VtcTrip_riderId_requestId_key" ON "VtcTrip"("riderId", "requestId");

-- CreateIndex
CREATE INDEX "VtcEvent_tripId_createdAt_idx" ON "VtcEvent"("tripId", "createdAt");

-- CreateIndex
CREATE INDEX "VtcContact_readAt_createdAt_idx" ON "VtcContact"("readAt", "createdAt");

-- AddForeignKey
ALTER TABLE "DriverProfile" ADD CONSTRAINT "DriverProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverDocument" ADD CONSTRAINT "DriverDocument_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualAudit" ADD CONSTRAINT "AnnualAudit_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycReminder" ADD CONSTRAINT "KycReminder_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ride" ADD CONSTRAINT "Ride_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ride" ADD CONSTRAINT "Ride_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ride" ADD CONSTRAINT "Ride_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideOffer" ADD CONSTRAINT "RideOffer_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideOffer" ADD CONSTRAINT "RideOffer_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideEvent" ADD CONSTRAINT "RideEvent_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcTerritory" ADD CONSTRAINT "VtcTerritory_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "VtcOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcAccount" ADD CONSTRAINT "VtcAccount_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "VtcOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcSession" ADD CONSTRAINT "VtcSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "VtcAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcTrip" ADD CONSTRAINT "VtcTrip_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "VtcAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcTrip" ADD CONSTRAINT "VtcTrip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "VtcAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcTrip" ADD CONSTRAINT "VtcTrip_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "VtcOperator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcDecline" ADD CONSTRAINT "VtcDecline_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "VtcTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcDecline" ADD CONSTRAINT "VtcDecline_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "VtcAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcEvent" ADD CONSTRAINT "VtcEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "VtcTrip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcEvent" ADD CONSTRAINT "VtcEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "VtcAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtcPayment" ADD CONSTRAINT "VtcPayment_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "VtcTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "VtcSettings" (id, paused) VALUES (1, false);
CREATE UNIQUE INDEX "VtcTrip_rider_open" ON "VtcTrip" ("riderId") WHERE status IN ('SEARCHING','ACCEPTED','DRIVER_EN_ROUTE','DRIVER_ARRIVED','IN_PROGRESS');
CREATE UNIQUE INDEX "VtcTrip_driver_active" ON "VtcTrip" ("driverId") WHERE status IN ('ACCEPTED','DRIVER_EN_ROUTE','DRIVER_ARRIVED','IN_PROGRESS');
ALTER TABLE "VtcOperator" ADD CONSTRAINT "VtcOperator_bps" CHECK (
  ("monthlyTurnoverBps" IS NULL OR "monthlyTurnoverBps" BETWEEN 0 AND 10000)
  AND ("perRideBps" IS NULL OR "perRideBps" BETWEEN 0 AND 10000)
);
