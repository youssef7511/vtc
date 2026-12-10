-- CreateEnum
CREATE TYPE "TunisiaPaymentMethod" AS ENUM ('CASH', 'CARD', 'D17');

-- AlterTable
ALTER TABLE "TunisiaAccount" ADD COLUMN     "acceptedPayments" "TunisiaPaymentMethod"[] DEFAULT ARRAY[]::"TunisiaPaymentMethod"[],
ADD COLUMN     "inactivitySuspendedUntil" TIMESTAMP(3),
ADD COLUMN     "lastDriverActivityAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TunisiaPayment" (
    "tripId" TEXT NOT NULL,
    "method" "TunisiaPaymentMethod" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "status" TEXT NOT NULL DEFAULT 'AWAITING_FARE',
    "amountMillimes" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TunisiaPayment_pkey" PRIMARY KEY ("tripId")
);

-- CreateTable
CREATE TABLE "TunisiaContact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "TunisiaContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TunisiaContact_readAt_createdAt_idx" ON "TunisiaContact"("readAt", "createdAt");

-- AddForeignKey
ALTER TABLE "TunisiaPayment" ADD CONSTRAINT "TunisiaPayment_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "TunisiaTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE;


UPDATE "TunisiaAccount" SET "lastDriverActivityAt" = CURRENT_TIMESTAMP WHERE role = 'DRIVER' AND "approvedAt" IS NOT NULL;
