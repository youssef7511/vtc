import { db, reply } from "@/lib/tn/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await db.vtcSettings.findUnique({ where: { id: 1 }, select: { id: true } });
    if (settings) return reply({ status: "ready" });
  } catch {
    return reply({ status: "unavailable" }, 503);
  }
  return reply({ status: "unavailable" }, 503);
}
