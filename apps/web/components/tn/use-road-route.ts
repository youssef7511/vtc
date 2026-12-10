"use client";

import { useEffect, useState } from "react";
import type { RequestRoadRoute, RoadRoute } from "../../lib/tn/maps";
import { distanceKm, inPilot, type Point } from "../../lib/tn/model";

export function useRoadRoute(pickup: Point | undefined, dropoff: Point | undefined, requestRoute?: RequestRoadRoute) {
  const aLat = pickup?.lat;
  const aLng = pickup?.lng;
  const bLat = dropoff?.lat;
  const bLng = dropoff?.lng;
  const key = `${aLat},${aLng}/${bLat},${bLng}`;
  const [result, setResult] = useState<{ key: string; route: RoadRoute } | null>(null);

  useEffect(() => {
    if (!requestRoute || aLat === undefined || aLng === undefined || bLat === undefined || bLng === undefined) return;
    const from = { lat: aLat, lng: aLng };
    const to = { lat: bLat, lng: bLng };
    if (!inPilot(from) || !inPilot(to) || distanceKm(from, to) < 0.05) return;
    const controller = new AbortController();
    void requestRoute(from, to, controller.signal).then((route) => {
      if (!controller.signal.aborted) setResult({ key, route });
    }).catch(() => {});
    return () => controller.abort();
  }, [requestRoute, aLat, aLng, bLat, bLng, key]);

  return requestRoute && result?.key === key ? result.route : null;
}
