"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { inPilot } from "@/lib/tn/model";
import { KoursLoading } from "./kours-loading";
import { FranceMap } from "./france-map";

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const input = z.object({ pickup: point.refine(inPilot), dropoff: point.refine(inPilot), route: z.unknown() });
const roadRoute = z.object({
  path: z.array(point).min(2).max(20_000),
  distanceMeters: z.number().nonnegative(),
  durationSeconds: z.number().nonnegative(),
});

export function EmbeddedRouteMap({ mapStyle }: { mapStyle?: string }) {
  const [trip, setTrip] = useState<z.infer<typeof input> | null>();
  useEffect(() => {
    const view = window as Window & { ReactNativeWebView?: { injectedObjectJson?: () => string } };
    try {
      const value = input.safeParse(JSON.parse(view.ReactNativeWebView?.injectedObjectJson?.() ?? "null"));
      setTrip(value.data ?? null);
    } catch { setTrip(null); }
  }, []);
  if (trip === undefined) return <div className="tn-embedded-map"><KoursLoading label="Chargement de la carte…" /></div>;
  if (!trip) return <div className="tn-embedded-map"><p>Carte de l’itinéraire indisponible.</p></div>;
  return <div className="tn-embedded-map"><FranceMap style={mapStyle} preview pickup={trip.pickup} dropoff={trip.dropoff}
    route={roadRoute.safeParse(trip.route).data ?? null} /></div>;
}
