import { z } from "zod";
import { RequestError } from "./http";
import type { RoadRoute } from "./maps";
import type { Point } from "./model";

const resultSchema = z.object({
  code: z.string(),
  routes: z.array(z.object({
    distance: z.number().nonnegative(),
    duration: z.number().nonnegative(),
    geometry: z.object({
      type: z.literal("LineString"),
      coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(20000),
    }),
  })).optional(),
});

export async function osrmRoute(base: string, pickup: Point, dropoff: Point): Promise<RoadRoute> {
  const waypoints = [pickup, dropoff].map(({ lng, lat }) => `${lng},${lat}`).join(";");
  const url = new URL(`route/v1/driving/${waypoints}`, base.endsWith("/") ? base : base + "/");
  url.search = new URLSearchParams({
    geometries: "geojson", overview: "full", radiuses: "150;150",
  }).toString();

  const unavailable = () => new RequestError(502, "Le calcul d’itinéraire est momentanément indisponible.");
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => {
    throw unavailable();
  });
  const result = resultSchema.safeParse(await response.json().catch(() => null));
  if (!result.success) throw unavailable();
  if (result.data.code === "NoRoute" || result.data.code === "NoSegment") {
    throw new RequestError(404, "Aucun itinéraire routier disponible pour ces points.");
  }
  const route = result.data.routes?.[0];
  if (!response.ok || result.data.code !== "Ok" || !route) throw unavailable();

  return {
    distanceMeters: route.distance,
    durationSeconds: route.duration,
    path: route.geometry.coordinates.map(([lng, lat]) => ({ lng, lat })),
  };
}

const ignSchema = z.object({
  distance: z.number().nonnegative(), duration: z.number().nonnegative(),
  distanceUnit: z.literal("meter"), timeUnit: z.literal("second"),
  geometry: z.object({ type: z.literal("LineString"), coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(20000) }),
});

export async function ignRoute(pickup: Point, dropoff: Point): Promise<RoadRoute> {
  const url = new URL("https://data.geopf.fr/navigation/itineraire");
  url.search = new URLSearchParams({
    resource: "bdtopo-osrm", profile: "car", optimization: "fastest", geometryFormat: "geojson",
    start: `${pickup.lng},${pickup.lat}`, end: `${dropoff.lng},${dropoff.lat}`,
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" }).catch(() => null);
  const parsed = ignSchema.safeParse(await response?.json().catch(() => null));
  if (!response?.ok || !parsed.success) throw new RequestError(502, "Le calcul d’itinéraire est momentanément indisponible.");
  const { distance, duration, geometry } = parsed.data;
  return { distanceMeters: distance, durationSeconds: duration, path: geometry.coordinates.map(([lng, lat]) => ({ lng, lat })) };
}
