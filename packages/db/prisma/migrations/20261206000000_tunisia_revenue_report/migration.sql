ALTER TABLE "TunisiaTrip" ADD COLUMN "completedAt" TIMESTAMP(3);

UPDATE "TunisiaTrip" AS trip
SET "completedAt" = COALESCE(
    (SELECT MIN(event."createdAt") FROM "TunisiaEvent" AS event
     WHERE event."tripId" = trip.id AND event.action = 'COMPLETED'),
    trip."updatedAt"
)
WHERE trip.status = 'COMPLETED';

CREATE INDEX "TunisiaTrip_status_completedAt_id_idx" ON "TunisiaTrip"("status", "completedAt", "id");

ALTER TABLE "TunisiaPayment"
    ADD COLUMN "commissionMillimes" INTEGER,
    ADD COLUMN "fareVersion" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "TunisiaPayment_commissionMillimes_range" CHECK (
        "commissionMillimes" IS NULL OR (
            "amountMillimes" IS NOT NULL AND "commissionMillimes" BETWEEN 0 AND "amountMillimes"
        )
    );

UPDATE "TunisiaPayment" AS payment
SET "commissionBps" = COALESCE(payment."commissionBps", CASE WHEN trip."vehicleClass" = 'VAN' THEN 700 ELSE 600 END),
    "commissionMillimes" = (
        payment."amountMillimes"::bigint *
        COALESCE(payment."commissionBps", CASE WHEN trip."vehicleClass" = 'VAN' THEN 700 ELSE 600 END) + 5000
    ) / 10000,
    status = CASE WHEN payment.status = 'AWAITING_FARE' THEN 'FARE_RECORDED' ELSE payment.status END
FROM "TunisiaTrip" AS trip
WHERE trip.id = payment."tripId" AND trip.status = 'COMPLETED'
    AND payment.currency = 'TND' AND payment."amountMillimes" >= 0;
