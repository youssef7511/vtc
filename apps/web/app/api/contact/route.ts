import type { NextRequest } from "next/server";
import { z } from "zod";
import { consumeLimit, db, handleError, nonceHash, reply, requestJson, RequestError } from "@/lib/tn/http";
import { publishLiveUpdates } from "@/lib/tn/live";

const form = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  subject: z.enum(["Utiliser Kours", "Devenir chauffeur", "Autre question"]),
  message: z.string().trim().min(10).max(1500),
  website: z.string().max(1000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const result = form.safeParse(await requestJson(request));
    if (!result.success) throw new RequestError(400, "Vérifiez vos informations et saisissez au moins 10 caractères.");
    const { website, ...data } = result.data;
    if (website) return reply({ ok: true }, 201);
    await consumeLimit("contact-total", 50, 60);
    await consumeLimit(`contact:${nonceHash(data.email)}`, 3, 60);
    await db.vtcContact.create({ data });
    await publishLiveUpdates(new Set(["admins"]));
    return reply({ ok: true }, 201);
  } catch (error) { return handleError(error); }
}
