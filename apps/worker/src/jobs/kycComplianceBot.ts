import {
  DocumentStatus,
  DriverAvailability,
  DriverStatus,
  PrismaClient,
  ReminderChannel,
  RideStatus,
} from "@prisma/client";
import { evaluateDriverCompliance } from "@kours/compliance";

const REMINDER_DAYS = [30, 15, 7, 6, 5, 4, 3] as const;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface NotificationDispatcher {
  sendPush(userId: string, title: string, body: string): Promise<void>;
  sendEmail(email: string, subject: string, text: string): Promise<void>;
  sendSms(phone: string, text: string): Promise<void>;
  disconnectDriverSocket(driverId: string): Promise<void>;
}

export async function runDailyKycScan(
  prisma: PrismaClient,
  notifier: NotificationDispatcher,
  now: Date = new Date(),
): Promise<void> {
  const targetDateOnly = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const drivers = await prisma.driverProfile.findMany({
    where: {
      status: {
        in: [DriverStatus.ACTIVE, DriverStatus.PENDING_ANNUAL_REVIEW],
      },
    },
    include: {
      user: true,
      documents: { where: { isCurrent: true } },
    },
  });

  for (const driver of drivers) {
    const anniversaryYear = now.getUTCFullYear();
    const anniversaryDate = new Date(
      Date.UTC(
        anniversaryYear,
        driver.registeredAt.getUTCMonth(),
        driver.registeredAt.getUTCDate(),
      ),
    );
    const daysToAnniversary = Math.ceil((anniversaryDate.getTime() - now.getTime()) / MS_PER_DAY);

    if (daysToAnniversary <= 30 && daysToAnniversary >= 0) {
      const existingAudit = await prisma.annualAudit.findUnique({
        where: {
          driverId_auditYear: {
            driverId: driver.id,
            auditYear: anniversaryYear,
          },
        },
      });

      if (!existingAudit) {
        await prisma.annualAudit.create({
          data: {
            driverId: driver.id,
            auditYear: anniversaryYear,
            dueAt: anniversaryDate,
          },
        });
      }

      if (
        (!existingAudit || !existingAudit.completedAt) &&
        driver.status === DriverStatus.ACTIVE
      ) {
        await prisma.driverProfile.update({
          where: { id: driver.id },
          data: {
            status: DriverStatus.PENDING_ANNUAL_REVIEW,
            nextAnnualAuditDueAt: anniversaryDate,
          },
        });
      }
    }

    const deadlines: number[] = [];
    for (const doc of driver.documents) {
      if (doc.expiresAt) {
        const diffDays = Math.floor((doc.expiresAt.getTime() - now.getTime()) / MS_PER_DAY);
        deadlines.push(diffDays);
      }
    }
    if (driver.nextAnnualAuditDueAt) {
      const diffAuditDays = Math.floor(
        (driver.nextAnnualAuditDueAt.getTime() - now.getTime()) / MS_PER_DAY,
      );
      deadlines.push(diffAuditDays);
    }

    const minDaysLeft = deadlines.length > 0 ? Math.min(...deadlines) : null;

    if (minDaysLeft !== null && (REMINDER_DAYS as ReadonlyArray<number>).includes(minDaysLeft)) {
      const channels: ReminderChannel[] = [ReminderChannel.PUSH, ReminderChannel.EMAIL];
      if ((minDaysLeft === 7 || minDaysLeft === 3) && driver.user.phone) {
        channels.push(ReminderChannel.SMS);
      }

      for (const channel of channels) {
        try {
          await prisma.kycReminder.create({
            data: {
              driverId: driver.id,
              daysLeft: minDaysLeft,
              targetDate: targetDateOnly,
              channel,
            },
          });

          const message = `Kours : vos documents VTC / contrôle annuel arrivent à échéance dans ${minDaysLeft} jour(s). Mettez à jour votre dossier pour éviter la suspension automatique.`;
          if (channel === ReminderChannel.PUSH) {
            await notifier.sendPush(driver.userId, "Échéance dossier Kours", message);
          } else if (channel === ReminderChannel.EMAIL) {
            await notifier.sendEmail(driver.user.email, "Rappel conformité VTC – Kours", message);
          } else if (channel === ReminderChannel.SMS && driver.user.phone) {
            await notifier.sendSms(driver.user.phone, message);
          }
        } catch {
          // Doublon empêché par @@unique
        }
      }
    }

    const docExpiredNow = driver.documents.some(
      (d) => d.expiresAt && d.expiresAt.getTime() <= now.getTime(),
    );
    const evalRes = evaluateDriverCompliance(
      {
        status: DriverStatus.ACTIVE,
        stripeOnboardingDone: driver.stripeOnboardingDone,
        nextAnnualAuditDueAt: driver.nextAnnualAuditDueAt,
        documents: driver.documents,
      },
      now,
    );

    if (docExpiredNow || !evalRes.isCompliant) {
      await suspendDriverNowOrAfterRide(prisma, notifier, driver.id, evalRes.reasons, now);
    }
  }
}

export async function suspendDriverNowOrAfterRide(
  prisma: PrismaClient,
  notifier: NotificationDispatcher,
  driverId: string,
  reasons: string[],
  now: Date = new Date(),
): Promise<void> {
  const activeRide = await prisma.ride.findFirst({
    where: {
      driverId,
      status: {
        in: [
          RideStatus.ACCEPTED,
          RideStatus.DRIVER_EN_ROUTE,
          RideStatus.DRIVER_ARRIVED,
          RideStatus.IN_PROGRESS,
        ],
      },
    },
  });

  const reasonText = reasons.join(", ");

  if (activeRide) {
    await prisma.driverProfile.update({
      where: { id: driverId },
      data: {
        suspendAfterRide: true,
        suspensionReason: reasonText,
      },
    });
    return;
  }

  await prisma.driverProfile.update({
    where: { id: driverId },
    data: {
      status: DriverStatus.SUSPENDED_EXPIRED_DOCS,
      availability: DriverAvailability.OFFLINE,
      suspendAfterRide: false,
      suspensionReason: reasonText,
      suspendedAt: now,
    },
  });

  await prisma.driverDocument.updateMany({
    where: {
      driverId,
      isCurrent: true,
      expiresAt: { lte: now },
    },
    data: {
      status: DocumentStatus.EXPIRED,
    },
  });

  await prisma.rideOffer.updateMany({
    where: {
      driverId,
      status: "PENDING",
    },
    data: {
      status: "CANCELLED",
      respondedAt: now,
    },
  });

  await notifier.disconnectDriverSocket(driverId);
}
