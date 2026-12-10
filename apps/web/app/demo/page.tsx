import { notFound } from "next/navigation";
import { KoursDemo } from "@/components/kours-demo";
import type { DemoView } from "@/lib/demo/model";
import { demoEnabled, demoSnapshot } from "@/lib/demo/session";

export const dynamic = "force-dynamic";
export default async function DemoPage({ searchParams }: PageProps<"/demo">) {
  if (!demoEnabled()) notFound();
  const { vue } = await searchParams;
  const view: DemoView = vue === "chauffeur" || vue === "operations" ? vue : "passager";
  return <KoursDemo initialView={view} initialSnapshot={demoSnapshot()} />;
}
