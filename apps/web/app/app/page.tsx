import { redirect } from "next/navigation";
import { VtcEntry } from "@/components/tn/vtc-entry";

export const dynamic = "force-dynamic";
export default function AppPage() {
  if (!process.env.DATABASE_URL && process.env.KOURS_DEMO === "1") redirect("/demo");
  return <VtcEntry role="PASSENGER" />;
}
