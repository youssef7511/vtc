import type { VtcRole } from "@prisma/client";
import { VtcApp } from "./vtc-app";

export function VtcEntry({ role, adminSection }: { role: VtcRole; adminSection?: "operations" | "revenue" | "franchises" }) {
  const googleKey = process.env.KOURS_GOOGLE_MAPS_WEB_KEY;
  return <VtcApp role={role} adminSection={adminSection} mapStyle={process.env.NEXT_PUBLIC_KOURS_MAP_STYLE}
    googleKey={googleKey} googleMapId={process.env.KOURS_GOOGLE_MAP_ID}
    roadRouting={Boolean(process.env.KOURS_OSRM_URL?.trim() || process.env.KOURS_IGN_ROUTING_ENABLED === "1" ||
      (googleKey && process.env.KOURS_GOOGLE_MAPS_SERVER_KEY))} />;
}
