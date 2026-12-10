"use client";

import { CarFront, MapPin, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as LibreMap, Marker } from "maplibre-gl";
import { places, type Coordinate, type DemoRoute } from "@/lib/demo/model";
import { MapFallback } from "./map-fallback";

const fallbackCenter: Coordinate = [2.358, 48.862];
const emptyLine = { type: "FeatureCollection", features: [] } as const;
const mapStyle = "https://tiles.openfreemap.org/styles/positron";

interface MapOptions {
  route: DemoRoute | null;
  driverPosition?: Coordinate;
  showRoute: boolean;
}

function markerElement(kind: "pickup" | "dropoff" | "driver") {
  const element = document.createElement("div");
  element.className = `map-marker map-marker--${kind}`;
  element.setAttribute("aria-hidden", "true");
  element.textContent = kind === "pickup" ? "A" : kind === "dropoff" ? "B" : "◆";
  return element;
}

export function RideMap({ route, driverPosition, showRoute = true }: {
  route: DemoRoute | null;
  driverPosition?: Coordinate;
  showRoute?: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const vehicle = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const options = useRef<MapOptions>({ route, driverPosition, showRoute });

  useEffect(() => {
    options.current = { route, driverPosition, showRoute };
  }, [route, driverPosition, showRoute]);

  useEffect(() => {
    let disposed = false;
    let resize: ResizeObserver | undefined;
    const timeout = window.setTimeout(() => setFallback(true), 8000);

    void import("maplibre-gl").then(({ Map, setWorkerUrl }) => {
      if (disposed || !element.current) return;
      try {
        setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
        const instance = new Map({
          container: element.current, style: mapStyle, center: fallbackCenter, zoom: 12.6,
          attributionControl: { compact: true }, scrollZoom: false,
          dragRotate: false, touchPitch: false, keyboard: true,
        });
        map.current = instance;

        instance.once("load", () => {
          instance.addSource("demo-route", { type: "geojson", data: { ...emptyLine, features: [] } });
          instance.addLayer({
            id: "demo-route-border", type: "line", source: "demo-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#ffffff", "line-width": 9 },
          });
          instance.addLayer({
            id: "demo-route-line", type: "line", source: "demo-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#07966e", "line-width": 5 },
          });
          window.clearTimeout(timeout);
          setFallback(false);
          setReady(true);
        });

        resize = new ResizeObserver(() => instance.resize());
        resize.observe(element.current);
      } catch {
        window.clearTimeout(timeout);
        setFallback(true);
      }
    }).catch(() => setFallback(true));

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
      markers.current = [];
      vehicle.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;

    let disposed = false;
    void import("maplibre-gl").then(({ LngLatBounds, Marker }) => {
      if (disposed) return;
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];

      const { route: currentRoute, showRoute: draw, driverPosition: position } = options.current;
      const source = instance.getSource<GeoJSONSource>("demo-route");
      source?.setData(currentRoute && draw
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: currentRoute.line } }
        : { ...emptyLine, features: [] });

      if (currentRoute) {
        const start = places[currentRoute.pickup].coordinate;
        const end = places[currentRoute.dropoff].coordinate;
        markers.current = [
          new Marker({ element: markerElement("pickup") }).setLngLat(start).addTo(instance),
          new Marker({ element: markerElement("dropoff") }).setLngLat(end).addTo(instance),
        ];

        const bounds = new LngLatBounds(start, start).extend(end);
        if (position) bounds.extend(position);
        instance.fitBounds(bounds, { padding: 65, maxZoom: 14.7, duration: 0 });
      } else {
        instance.jumpTo({ center: position ?? fallbackCenter, zoom: 12.6 });
      }
    });
    return () => { disposed = true; };
  }, [ready, route?.pickup, route?.dropoff, showRoute]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    if (!driverPosition) {
      vehicle.current?.remove();
      vehicle.current = null;
      return;
    }

    let disposed = false;
    void import("maplibre-gl").then(({ Marker }) => {
      if (disposed) return;
      if (!vehicle.current) {
        vehicle.current = new Marker({ element: markerElement("driver") }).setLngLat(driverPosition).addTo(instance);
      } else {
        vehicle.current.setLngLat(driverPosition);
      }
    });
    return () => { disposed = true; };
  }, [ready, driverPosition]);

  return (
    <div className="ride-map" aria-label="Carte de Paris">
      <div className="map-placeholder" aria-hidden="true">
        <div className="map-water" />
        <div className="map-park map-park--north" />
        <div className="map-park map-park--south" />
        <b className="map-label">PARIS</b>
        {(!ready || fallback) && <MapFallback route={route} driverPosition={driverPosition} showRoute={showRoute} />}
      </div>
      <div className="map-canvas" ref={element} style={{ visibility: ready && !fallback ? "visible" : "hidden" }} />
      {fallback && <div className="map-message">Carte indisponible · Paris</div>}
      {ready && !fallback && (
        <div className="map-zoom">
          <button type="button" aria-label="Zoom avant" onClick={() => map.current?.zoomIn()}><Plus size={19} /></button>
          <button type="button" aria-label="Zoom arrière" onClick={() => map.current?.zoomOut()}><Minus size={19} /></button>
        </div>
      )}
      <div className="map-location">{driverPosition ? <CarFront size={15} /> : <MapPin size={15} />} Paris, France</div>
    </div>
  );
}
