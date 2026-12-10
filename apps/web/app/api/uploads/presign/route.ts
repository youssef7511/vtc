import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import * as crypto from "node:crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { DocumentStatus, DocumentType, PrismaClient } from "@prisma/client";
import { requireAuth, AuthError } from "@/lib/auth";

const prisma = new PrismaClient();

const s3 = new S3Client({
  region: process.env.S3_REGION ?? "eu-west-3",
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "",
  },
});

const presignSchema = z.object({
  documentType: z.nativeEnum(DocumentType),
  contentType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
  fileSha256: z.string().length(64),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req, ["DRIVER"]);
    if (!session.driverId) {
      return NextResponse.json({ ok: false, error: "DRIVER_PROFILE_MISSING" }, { status: 400 });
    }

    const body = presignSchema.parse(await req.json());
    const ext =
      body.contentType === "application/pdf"
        ? "pdf"
        : body.contentType === "image/png"
          ? "png"
          : "jpg";

    const s3Key = `kyc/${session.driverId}/${body.documentType}/${crypto.randomUUID()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: process.env.S3_BUCKET ?? "kours-kyc-private",
      Key: s3Key,
      ContentType: body.contentType,
      ServerSideEncryption: "AES256",
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

    const doc = await prisma.$transaction(async (tx) => {
      await tx.driverDocument.updateMany({
        where: {
          driverId: session.driverId!,
          type: body.documentType,
          isCurrent: true,
        },
        data: { isCurrent: false },
      });

      return tx.driverDocument.create({
        data: {
          driverId: session.driverId!,
          type: body.documentType,
          status: DocumentStatus.UPLOADED,
          s3Key,
          fileSha256: body.fileSha256,
          isCurrent: true,
        },
      });
    });

    return NextResponse.json({
      ok: true,
      uploadUrl,
      documentId: doc.id,
      s3Key,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ ok: false, error: err.code }, { status: err.status });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.flatten() }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
