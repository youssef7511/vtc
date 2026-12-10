"use client";

import { requestWebRoute, type RoadRoute } from "@/lib/tn/maps";
import type { Point } from "@/lib/tn/model";
import { GoogleMap } from "./google-map";
import { FranceMap } from "./france-map";
import { useRoadRoute } from "./use-road-route";

export type MapConfig = { mapStyle?: string; googleKey?: string; googleMapId?: string; roadRouting?: boolean; logo?: string };

export function TripMap({ config, pickup, dropoff, driver, userPosition, onPick, worker, roadRoute, preview = false }: {
  config: MapConfig; pickup?: Point; dropoff?: Point; driver?: Point | null; userPosition?: Point | null;
  onPick?: (point: Point) => void; worker?: string; roadRoute?: RoadRoute | null; preview?: boolean;
}) {
  const route = useRoadRoute(pickup, dropoff, roadRoute === undefined && config.roadRouting ? requestWebRoute : undefined);
  const points = { pickup, dropoff, driver, userPosition, onPick, preview, route: roadRoute ?? route };
  return config.googleKey
    ? <GoogleMap apiKey={config.googleKey} mapId={config.googleMapId} {...points} />
    : <FranceMap {...points} workerUrl={worker} style={config.mapStyle} logo={config.logo} />;
}
