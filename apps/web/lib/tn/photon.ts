import { z } from "zod";
import { RequestError } from "./http";
import { inPilot, paris, pilotBounds, type Stop } from "./model";

const feature = z.object({
  geometry: z.object({ type: z.literal("Point"), coordinates: z.tuple([z.number(), z.number()]) }),
  properties: z.object({
    name: z.string().optional(), street: z.string().optional(), housenumber: z.string().optional(),
    district: z.string().optional(), city: z.string().optional(),
  }),
});
const collection = z.object({ features: z.array(z.unknown()) });

export async function photonPlaces(query: string): Promise<Stop[]> {
  const url = new URL(process.env.KOURS_PHOTON_URL || "https://photon.komoot.io/api/");
  const { west, south, east, north } = pilotBounds;
  url.search = new URLSearchParams({
    q: query, bbox: [west, south, east, north].join(","), limit: "5", lang: "fr",
    lat: String(paris.lat), lon: String(paris.lng),
  }).toString();

  const unavailable = () => new RequestError(502, "Recherche indisponible. Vous pouvez placer un repère sur la carte.");
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" }).catch(() => {
    throw unavailable();
  });
  if (!response.ok) throw unavailable();
  const result = collection.safeParse(await response.json().catch(() => null));
  if (!result.success) throw unavailable();

  return result.data.features.slice(0, 5).flatMap((item) => {
    const parsed = feature.safeParse(item);
    if (!parsed.success) return [];
    const [lng, lat] = parsed.data.geometry.coordinates;
    const { name, street, housenumber, district, city } = parsed.data.properties;
    const address = [housenumber, street].filter(Boolean).join(" ");
    const label = [...new Set([name, street && address, district, city].filter(Boolean))].join(", ").slice(0, 140);
    if (label.length < 2 || !inPilot({ lat, lng })) return [];
    return [{ name: label, lat, lng }];
  });
}
