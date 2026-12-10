import { distanceKm, type Point, type Stop } from "./model";

export interface RoadRoute { path: Point[]; distanceMeters: number; durationSeconds: number; }
export type SearchPlaces = (query: string, signal: AbortSignal) => Promise<Stop[]>;
export type RequestRoadRoute = (pickup: Point, dropoff: Point, signal: AbortSignal) => Promise<RoadRoute>;
const formatDistance = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function formatRouteEstimate(pickup: Point, dropoff: Point, route: RoadRoute | null) {
  return route ? `${formatDistance.format(route.distanceMeters / 1000)} km · env. ${Math.ceil(route.durationSeconds / 60)} min`
    : `${formatDistance.format(distanceKm(pickup, dropoff))} km à vol d’oiseau`;
}

export async function mapsRequest<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/v1/maps", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Service cartographique indisponible.");
  return data as T;
}

export const searchWebPlaces: SearchPlaces = async (query, signal) =>
  (await mapsRequest<{ places: Stop[] }>({ action: "search", query }, signal)).places;

export const requestWebRoute: RequestRoadRoute = async (pickup, dropoff, signal) =>
  (await mapsRequest<{ route: RoadRoute }>({ action: "route", pickup, dropoff }, signal)).route;
