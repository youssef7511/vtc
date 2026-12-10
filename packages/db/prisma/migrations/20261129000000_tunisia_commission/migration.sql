CREATE TYPE "TunisiaVehicleClass" AS ENUM ('CLASSIC', 'VAN');

ALTER TABLE "TunisiaAccount"
    ADD COLUMN "vehicleClass" "TunisiaVehicleClass" NOT NULL DEFAULT 'CLASSIC';

ALTER TABLE "TunisiaTrip"
    ADD COLUMN "vehicleClass" "TunisiaVehicleClass" NOT NULL DEFAULT 'CLASSIC';

ALTER TABLE "TunisiaPayment"
    ADD COLUMN "commissionBps" INTEGER,
    ADD CONSTRAINT "TunisiaPayment_commissionBps_range"
    CHECK ("commissionBps" BETWEEN 0 AND 10000);
