import PDFDocument from "pdfkit";
import { InvoiceType, PrismaClient, VatRegime } from "@prisma/client";

function formatEur(cents: number): string {
  return `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}

export async function buildBookingOrderPdfBuffer(
  prisma: PrismaClient,
  rideId: string,
): Promise<Buffer> {
  const ride = await prisma.ride.findUnique({
    where: { id: rideId },
    include: {
      passenger: true,
      driver: { include: { user: true } },
      vehicle: true,
    },
  });

  if (!ride || !ride.driver || !ride.orderNumber) {
    throw new Error("Course ou chauffeur introuvable pour le bon de commande.");
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).fillColor("#0F172A").text("KOURS – BON DE COMMANDE VTC", { align: "left" });
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text("Justification de réservation préalable (Code des transports – Art. R.3120-2)");

    doc.moveDown(1.2);
    doc.fontSize(11).fillColor("#0F172A");
    doc.text(`Numéro de bon de commande : ${ride.orderNumber}`);
    doc.text(
      `Date et heure de réservation : ${(ride.orderIssuedAt ?? ride.createdAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`,
    );

    doc.moveDown(1);
    doc.fontSize(12).text("1. Exploitant / Chauffeur VTC", { underline: true });
    doc.fontSize(10);
    doc.text(`Chauffeur : ${ride.driver.user.firstName} ${ride.driver.user.lastName}`);
    if (ride.vehicle) {
      doc.text(
        `Véhicule : ${ride.vehicle.make} ${ride.vehicle.model} – Immatriculation : ${ride.vehicle.plate}`,
      );
    }

    doc.moveDown(1);
    doc.fontSize(12).text("2. Passager & Prestation commandée", { underline: true });
    doc.fontSize(10);
    doc.text(`Passager : ${ride.passenger.firstName} ${ride.passenger.lastName}`);
    doc.text(`Lieu de prise en charge : ${ride.pickupAddress}`);
    doc.text(`Destination : ${ride.dropoffAddress}`);
    doc.text(`Distance estimée : ${ride.distanceKm.toFixed(1)} km (${ride.durationMin} min)`);
    doc.text(`Forfait convenu à la réservation : ${formatEur(ride.clientTotalTTCCents)} TTC`);

    doc.end();
  });
}

export async function buildInvoicePdfBuffer(
  prisma: PrismaClient,
  rideId: string,
  type: InvoiceType,
): Promise<{ buffer: Buffer; invoiceNumber: string }> {
  const ride = await prisma.ride.findUnique({
    where: { id: rideId },
    include: {
      passenger: true,
      driver: { include: { user: true } },
    },
  });

  if (!ride) {
    throw new Error("Course introuvable.");
  }

  const invoiceNumber =
    type === InvoiceType.CLIENT_RECEIPT
      ? `FAC-CLI-${new Date().getFullYear()}-${ride.id.slice(-6).toUpperCase()}`
      : `FAC-COM-${new Date().getFullYear()}-${ride.id.slice(-6).toUpperCase()}`;

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).fillColor("#0F172A").text(`KOURS – FACTURE ${invoiceNumber}`);
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text(`Date d'émission : ${new Date().toLocaleDateString("fr-FR")}`);
    doc.moveDown(1.2);

    if (type === InvoiceType.CLIENT_RECEIPT) {
      doc.fontSize(11).fillColor("#0F172A");
      doc.text(`Client : ${ride.passenger.firstName} ${ride.passenger.lastName}`);
      doc.text(`Trajet : ${ride.pickupAddress} -> ${ride.dropoffAddress}`);
      doc.moveDown(0.8);

      const isFranchise = ride.driver?.vatRegime === VatRegime.FRANCHISE_BASE;
      if (isFranchise) {
        doc.text(`Prestation de transport VTC : ${formatEur(ride.transportTTCCents)}`);
        doc.fontSize(9).text("TVA non applicable, art. 293 B du CGI (chauffeur en franchise).");
      } else {
        doc.text(`Transport VTC HT : ${formatEur(ride.transportHTCents)}`);
        doc.text(`TVA Transport (10 %) : ${formatEur(ride.transportVatAmountCents)}`);
        doc.text(`Sous-total Transport TTC : ${formatEur(ride.transportTTCCents)}`);
      }

      doc.moveDown(0.5);
      doc.fontSize(11);
      doc.text(`Frais de mise en relation Kours HT : ${formatEur(ride.bookingFeeHTCents)}`);
      doc.text(
        `Total payé en ligne (Stripe) : ${formatEur(ride.clientTotalTTCCents)} TTC`,
        { underline: true },
      );
    } else {
      doc.fontSize(11).fillColor("#0F172A");
      doc.text(
        `Chauffeur partenaire : ${ride.driver?.user.firstName ?? ""} ${ride.driver?.user.lastName ?? ""}`,
      );
      doc.text(`Course référence : ${ride.orderNumber ?? ride.id}`);
      doc.moveDown(0.8);
      doc.text(`Commission plateforme Kours HT : ${formatEur(ride.commissionHTCents)}`);
      doc.text(`Frais techniques HT : ${formatEur(ride.bookingFeeHTCents)}`);
      doc.text(`TVA plateforme (20 %) : ${formatEur(ride.platformVatAmountCents)}`);
      doc.text(`Total retenu TTC : ${formatEur(ride.platformTotalTTCCents)}`);
      doc.text(`Net reversé au chauffeur : ${formatEur(ride.driverNetEarningsCents)}`, {
        underline: true,
      });
    }

    doc.end();
  });

  return { buffer, invoiceNumber };
}
