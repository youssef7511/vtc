"use client";

import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import type { RoadRoute } from "@/lib/tn/maps";
import { paris, type Point } from "@/lib/tn/model";
import { KoursLoading } from "./kours-loading";

const coordinates = (point: Point): [number, number] => [point.lng, point.lat];

const defaultMapStyle = "https://tiles.openfreemap.org/styles/liberty";

export function FranceMap({ pickup, dropoff, driver, userPosition, route, onPick, workerUrl, style, preview, logo }: {
  pickup?: Point; dropoff?: Point; driver?: Point | null; userPosition?: Point | null; route: RoadRoute | null;
  onPick?: (point: Point) => void; workerUrl?: string; style?: string; preview?: boolean; logo?: string;
}) {
  const target = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const markers = useRef<LibreMarker[]>([]);
  const choice = useRef(onPick);
  choice.current = onPick;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setReady(false);
    setFailed(false);
    let closed = false;
    let resize: ResizeObserver | undefined;
    const timeout = window.setTimeout(() => setFailed(true), 12000);
    void import("maplibre-gl").then(({ Map, NavigationControl, setWorkerUrl }) => {
      if (closed || !target.current) return;
      setWorkerUrl(workerUrl ?? new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      const instance = new Map({
        container: target.current, style: style?.trim() || defaultMapStyle, center: coordinates(paris), zoom: 12,
        scrollZoom: false, dragRotate: false, touchPitch: false, attributionControl: { compact: true },
        interactive: !preview,
      });
      map.current = instance;
      if (!preview) instance.addControl(new NavigationControl({ showCompass: false }));
      instance.on("click", (event) => choice.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng }));
      instance.once("load", () => {
        instance.addSource("trip", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        instance.addLayer({ id: "trip", source: "trip", type: "line", paint: {
          "line-color": "#047857", "line-width": 4, "line-dasharray": [2, 2],
        } });
        window.clearTimeout(timeout);
        setFailed(false);
        setReady(true);
      });
      resize = new ResizeObserver(() => instance.resize());
      resize.observe(target.current);
    }).catch(() => { if (!closed) setFailed(true); });
    return () => {
      closed = true;
      window.clearTimeout(timeout);
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, [workerUrl, style, preview, attempt]);

  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  const dropoffLat = dropoff?.lat;
  const dropoffLng = dropoff?.lng;
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || userPosition) return;
    const a = pickupLat !== undefined && pickupLng !== undefined ? { lat: pickupLat, lng: pickupLng } : null;
    const b = dropoffLat !== undefined && dropoffLng !== undefined ? { lat: dropoffLat, lng: dropoffLng } : null;
    if (a && b) {
      const lngs = route?.path.map(({ lng }) => lng) ?? [];
      const lats = route?.path.map(({ lat }) => lat) ?? [];
      instance.fitBounds([
        [Math.min(a.lng, b.lng, ...lngs), Math.min(a.lat, b.lat, ...lats)],
        [Math.max(a.lng, b.lng, ...lngs), Math.max(a.lat, b.lat, ...lats)],
      ], { padding: preview ? 27 : 56, maxZoom: 15, duration: 0 });
    }
    else if (a || b) instance.jumpTo({ center: coordinates((a ?? b)!), zoom: 14 });
    else instance.jumpTo({ center: coordinates(paris), zoom: 12 });
  }, [ready, pickupLat, pickupLng, dropoffLat, dropoffLng, route, preview, userPosition]);

  useEffect(() => {
    if (ready && userPosition) map.current?.jumpTo({ center: coordinates(userPosition), zoom: 15 });
  }, [ready, userPosition]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const points = route?.path ?? (pickup && dropoff ? [pickup, dropoff] : []);
    instance.getSource<GeoJSONSource>("trip")?.setData(points.length > 1
      ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points.map(coordinates) } }
      : { type: "FeatureCollection", features: [] });
    instance.setPaintProperty("trip", "line-dasharray", route ? undefined : [2, 2]);
  }, [ready, pickup, dropoff, route]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    let cancelled = false;
    void import("maplibre-gl").then(({ Marker }) => {
      if (cancelled) return;
      markers.current.forEach((marker) => marker.remove());
      const entries = [[pickup, "A", "pickup"], [dropoff, "B", "dropoff"], [driver, "◆", "driver"], [userPosition, "●", "position"]] as const;
      markers.current = entries.flatMap(([point, label, kind]) => {
        if (!point) return [];
        const node = document.createElement("span");
        node.className = `map-marker map-marker--${kind}`;
        node.textContent = label;
        if (kind === "position") node.setAttribute("aria-label", "Ma position");
        return [new Marker({ element: node }).setLngLat(coordinates(point)).addTo(instance)];
      });
    });
    return () => { cancelled = true; };
  }, [ready, pickup, dropoff, driver, userPosition]);

  return <div className="ride-map tn-map" aria-label="Carte du Île-de-France">
    <div ref={target} className="map-canvas" style={{ visibility: ready && !failed ? "visible" : "hidden", cursor: onPick ? "crosshair" : undefined }} />
    {failed ? <div className="tn-map-placeholder"><MapPin size={25} /><strong>Carte indisponible</strong>
      {!preview && <button type="button" className="button secondary" onClick={() => setAttempt(attempt + 1)}>Réessayer</button>}</div>
      : !ready && <div className="tn-map-placeholder"><KoursLoading label="Chargement de la carte…" logo={logo} /></div>}
    {ready && !failed && !preview && pickup && dropoff && <span className="map-location">{route ? "Itinéraire routier" : "Ligne indicative"}</span>}
  </div>;
}
