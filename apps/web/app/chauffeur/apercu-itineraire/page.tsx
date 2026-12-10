import { EmbeddedRouteMap } from "@/components/tn/embedded-route-map";

export const metadata = { title: "Itinéraire · Kours", robots: { index: false, follow: false } };

export default function RoutePreviewPage() {
  return <EmbeddedRouteMap mapStyle={process.env.NEXT_PUBLIC_KOURS_MAP_STYLE} />;
}
