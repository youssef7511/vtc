import { VtcEntry } from "@/components/tn/vtc-entry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kours — Administration", robots: { index: false, follow: false } };

export default function AdminPage() {
  return <VtcEntry role="ADMIN" />;
}
