import { z } from "zod";
import { places, type DemoAction, type PlaceId } from "@/lib/demo/model";
import { DemoError, demoEnabled, demoSnapshot } from "@/lib/demo/session";
import { PayloadTooLargeError, readBoundedJson } from "@/lib/tn/request-limits";

export const runtime = "nodejs";

const place = z.custom<PlaceId>((value) => typeof value === "string" && Object.hasOwn(places, value));
const rideId = z.string().regex(/^KRS-\d+$/);
const schema: z.ZodType<DemoAction> = z.union([
  z.object({ action: z.literal("quote"), pickup: place, dropoff: place }),
  z.object({ action: z.literal("book"), quoteId: z.string().uuid() }),
  z.object({ action: z.literal("driverOnline"), online: z.boolean() }),
  z.object({ action: z.literal("setBookingsPaused"), paused: z.boolean() }),
  z.object({ action: z.enum(["approveDocuments", "reset"]) }),
  z.object({ action: z.enum(["accept", "decline", "depart", "arrive", "finish", "cancelRider", "cancelOps"]), rideId }),
  z.object({ action: z.literal("start"), rideId, pin: z.string().regex(/^\d{4}$/) }),
]);

const headers = { "Cache-Control": "no-store" };

export function GET() {
  if (!demoEnabled()) return new Response(null, { status: 404 });
  return Response.json(demoSnapshot(), { headers });
}

export async function POST(request: Request) {
  if (!demoEnabled()) return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const contentType = request.headers.get("content-type")?.split(";")[0];
  if ((origin && origin !== `http://${host}` && origin !== `https://${host}`) || contentType !== "application/json") {
    return Response.json({ error: "Requête de démonstration invalide." }, { status: 403, headers });
  }

  try {
    const parsed = schema.safeParse(await readBoundedJson(request, 8192));
    if (!parsed.success) return Response.json({ error: "Action invalide." }, { status: 400, headers });
    return Response.json(demoSnapshot(parsed.data), { headers });
  } catch (error) {
    if (error instanceof DemoError) return Response.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof PayloadTooLargeError) return new Response(null, { status: 413, headers });
    if (error instanceof SyntaxError) return Response.json({ error: "Action invalide." }, { status: 400, headers });
    throw error;
  }
}
