import { VtcEntry } from "@/components/tn/vtc-entry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kours — Rapport CA", robots: { index: false, follow: false } };

export default function RevenuePage() {
  return <VtcEntry role="ADMIN" adminSection="revenue" />;
}
