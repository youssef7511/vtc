"use client";

import { useEffect, useRef, useState } from "react";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { RoadRoute } from "@/lib/tn/maps";
import { paris, type Point } from "@/lib/tn/model";

let loaded = false;

export function GoogleMap({ apiKey, mapId, route, pickup, dropoff, driver, userPosition, onPick, preview }: {
  apiKey: string; mapId?: string; route: RoadRoute | null; pickup?: Point; dropoff?: Point; driver?: Point | null; userPosition?: Point | null;
  onPick?: (point: Point) => void; preview?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef(onPick);
  handlers.current = onPick;
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [error, setError] = useState(false);
  const points = useRef({ pickup, dropoff, driver, userPosition });
  points.current = { pickup, dropoff, driver, userPosition };

  useEffect(() => {
    let closed = false;
    let listener: google.maps.MapsEventListener | undefined;
    if (!loaded) {
      setOptions({ key: apiKey, v: "weekly", language: "fr", region: "TN" });
      loaded = true;
    }
    void importLibrary("maps").then(({ Map }) => {
      if (!host.current || closed) return;
      const instance = new Map(host.current, {
        center: paris, zoom: 12, mapId: mapId || "DEMO_MAP_ID", streetViewControl: false,
        mapTypeControl: false, fullscreenControl: false,
        gestureHandling: preview ? "none" : "cooperative", zoomControl: !preview, keyboardShortcuts: !preview,
      });
      listener = instance.addListener("click", (event: google.maps.MapMouseEvent) => {
        if (event.latLng) handlers.current?.(event.latLng.toJSON());
      });
      setMap(instance);
    }).catch(() => { if (!closed) setError(true); });
    return () => { closed = true; listener?.remove(); };
  }, [apiKey, mapId, preview]);

  const aLat = pickup?.lat;
  const aLng = pickup?.lng;
  const bLat = dropoff?.lat;
  const bLng = dropoff?.lng;
  useEffect(() => {
    if (!map || userPosition) return;
    if (aLat === undefined || aLng === undefined || bLat === undefined || bLng === undefined) return;
    map.fitBounds({
      north: Math.max(aLat, bLat), south: Math.min(aLat, bLat),
      east: Math.max(aLng, bLng), west: Math.min(aLng, bLng),
    }, preview ? 26 : 52);
  }, [map, aLat, aLng, bLat, bLng, preview, userPosition]);

  useEffect(() => {
    if (map && userPosition) { map.setCenter(userPosition); map.setZoom(15); }
  }, [map, userPosition]);

  const driverLat = driver?.lat;
  const driverLng = driver?.lng;
  useEffect(() => {
    if (!map) return;
    let closed = false;
    let markers: google.maps.marker.AdvancedMarkerElement[] = [];
    let path: google.maps.Polyline | undefined;
    void Promise.all([importLibrary("marker"), importLibrary("maps")]).then(([{ AdvancedMarkerElement, PinElement }, { Polyline }]) => {
      if (closed) return;
      const { pickup, dropoff, driver, userPosition } = points.current;
      markers = ([["A", pickup], ["B", dropoff], ["◆", driver], ["●", userPosition]] as const).flatMap(([label, point]) => {
        if (!point) return [];
        const pin = new PinElement({ glyphText: label, background: label === "●" ? "#1976c6" : "#087351", borderColor: "#fff", glyphColor: "#fff" });
        return [new AdvancedMarkerElement({ map, position: point, title: label, content: pin })];
      });
      const line = route?.path ?? (pickup && dropoff ? [pickup, dropoff] : []);
      if (line.length > 1) path = new Polyline({ map, path: line, strokeColor: "#047857", strokeOpacity: 0.85, strokeWeight: route ? 5 : 2 });
    }).catch(() => {});
    return () => { closed = true; markers.forEach((marker) => { marker.map = null; }); path?.setMap(null); };
  }, [map, route, aLat, aLng, bLat, bLng, driverLat, driverLng, userPosition]);

  return <div className="ride-map tn-map">
    <div ref={host} className="map-canvas" />
    {error && <div className="tn-map-placeholder">Carte Google indisponible</div>}
    {!error && !preview && pickup && dropoff && <span className="map-location">{route
      ? `${(route.distanceMeters / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km · ${Math.ceil(route.durationSeconds / 60)} min`
      : "Ligne indicative"}</span>}
  </div>;
}
