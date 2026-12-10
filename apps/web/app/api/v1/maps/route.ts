import type { NextRequest } from "next/server";
import { z } from "zod";
import { consumeLimit, handleError, reply, requestJson, requireAccount, RequestError } from "@/lib/tn/http";
import { distanceKm, inPilot, pilotBounds, type Point } from "@/lib/tn/model";
import { ignRoute, osrmRoute } from "@/lib/tn/osrm";
import { photonPlaces } from "@/lib/tn/photon";

const point = z.object({ lat: z.number(), lng: z.number() }).refine(inPilot);
const session = z.string().uuid();

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search"), query: z.string().trim().min(2).max(140) }),
  z.object({ action: z.literal("autocomplete"), query: z.string().trim().min(2).max(120), session }),
  z.object({ action: z.literal("detail"), id: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/), session }),
  z.object({ action: z.literal("route"), pickup: point, dropoff: point }),
]);

async function google(url: string, key: string, mask: string, body?: object) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": mask,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store", signal: AbortSignal.timeout(6500),
  }).catch(() => { throw new RequestError(502, "Le service cartographique est momentanément indisponible."); });
  if (!response.ok) throw new RequestError(502, "Le service cartographique est momentanément indisponible.");
  return response.json() as Promise<unknown>;
}

const predictions = z.object({ suggestions: z.array(z.object({
  placePrediction: z.object({ placeId: z.string(), text: z.object({ text: z.string() }) }).optional(),
})).optional() });
const placesEndpoint = "https://places.googleapis.com/v1/places";
const waypoint = (p: Point) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

export async function POST(request: NextRequest) {
  try {
    const account = await requireAccount(request);
    const result = input.safeParse(await requestJson(request));
    if (!result.success) throw new RequestError(400, "Recherche ou coordonnées invalides.");
    const data = result.data;
    if (data.action === "search") {
      await consumeLimit(`maps:search:${account.id}`, 45, 1);
      return reply({ places: await photonPlaces(data.query) });
    }

    if (data.action === "route") {
      if (distanceKm(data.pickup, data.dropoff) < 0.05) throw new RequestError(400, "Les deux points sont trop proches.");
      const osrm = process.env.KOURS_OSRM_URL?.trim();
      const ign = process.env.KOURS_IGN_ROUTING_ENABLED === "1";
      if (osrm || ign) {
        await consumeLimit(`maps:route:${account.id}`, 15, 1);
        if (osrm) {
          try { return reply({ route: await osrmRoute(osrm, data.pickup, data.dropoff) }); }
          catch (error) {
            if (!ign || !(error instanceof RequestError) || error.status !== 502) throw error;
          }
        }
        return reply({ route: await ignRoute(data.pickup, data.dropoff) });
      }
    }

    const key = process.env.KOURS_GOOGLE_MAPS_SERVER_KEY;
    if (!key) throw new RequestError(503, "Le service Google Maps n’est pas encore configuré.");
    await consumeLimit(`maps:${data.action}:${account.id}`, data.action === "autocomplete" ? 45 : 15, 1);
    if (data.action === "autocomplete") {
      const provider = predictions.safeParse(await google(`${placesEndpoint}:autocomplete`, key,
        "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text", {
          input: data.query, sessionToken: data.session, languageCode: "fr", includedRegionCodes: ["fr"],
          locationRestriction: { rectangle: {
            low: { latitude: pilotBounds.south, longitude: pilotBounds.west },
            high: { latitude: pilotBounds.north, longitude: pilotBounds.east },
          } },
        }));
      if (!provider.success) throw new RequestError(502, "La recherche est momentanément indisponible.");
      return reply({ places: (provider.data.suggestions ?? []).flatMap(({ placePrediction }) =>
        placePrediction ? [{ id: placePrediction.placeId, label: placePrediction.text.text }] : []).slice(0, 5) });
    }

    if (data.action === "detail") {
      const url = `${placesEndpoint}/${encodeURIComponent(data.id)}?sessionToken=${encodeURIComponent(data.session)}`;
      const found = z.object({ location: z.object({ latitude: z.number(), longitude: z.number() }) })
        .safeParse(await google(url, key, "location"));
      if (!found.success) throw new RequestError(404, "Lieu introuvable.");
      const position = { lat: found.data.location.latitude, lng: found.data.location.longitude };
      if (!inPilot(position)) throw new RequestError(400, "Ce lieu est hors de la zone du Île-de-France.");
      return reply({ position });
    }

    const raw = await google("https://routes.googleapis.com/directions/v2:computeRoutes", key,
      "routes.distanceMeters,routes.duration,routes.polyline.geoJsonLinestring", {
        origin: waypoint(data.pickup), destination: waypoint(data.dropoff),
        travelMode: "DRIVE", polylineEncoding: "GEO_JSON_LINESTRING", languageCode: "fr", regionCode: "fr",
      });
    const provider = z.object({ routes: z.array(z.object({
      distanceMeters: z.number().nonnegative(),
      duration: z.string().regex(/^\d+(\.\d+)?s$/),
      polyline: z.object({ geoJsonLinestring: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(20000) }) }),
    })).optional() }).safeParse(raw);
    const route = provider.success ? provider.data.routes?.[0] : undefined;
    if (!route) throw new RequestError(404, "Aucun itinéraire routier disponible.");
    return reply({ route: {
      distanceMeters: route.distanceMeters, durationSeconds: Number(route.duration.slice(0, -1)),
      path: route.polyline.geoJsonLinestring.coordinates.map(([lng, lat]) => ({ lat, lng })),
    } });
  } catch (error) { return handleError(error); }
}
