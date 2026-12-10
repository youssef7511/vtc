"use client";

import { useEffect, useRef } from "react";
import { type Coordinate, type DemoRoute } from "@/lib/demo/model";

export function MapFallback({ route, driverPosition, showRoute }: {
  route: DemoRoute | null;
  driverPosition?: Coordinate;
  showRoute: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    function draw() {
      if (!canvas || !context) return;
      const { clientWidth: width, clientHeight: height } = canvas;
      const dpr = window.devicePixelRatio;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      context.scale(dpr, dpr);

      const line = route?.line ?? [];
      const points = [...line, ...(driverPosition ? [driverPosition] : [])];
      if (!points.length) return;

      const longitudes = points.map(([longitude]) => longitude);
      const latitudes = points.map(([, latitude]) => latitude);
      const west = Math.min(...longitudes);
      const east = Math.max(...longitudes);
      const south = Math.min(...latitudes);
      const north = Math.max(...latitudes);
      const scale = Math.min(
        (width - 96) / Math.max(0.008, (east - west) * 0.66),
        (height - 84) / Math.max(0.008, north - south),
      );

      function position([longitude, latitude]: Coordinate) {
        return [
          width / 2 + (longitude - (east + west) / 2) * scale * 0.66,
          height / 2 - (latitude - (north + south) / 2) * scale,
        ] as const;
      }

      function marker(point: Coordinate, color: string, label: string) {
        if (!context) return;
        const [x, y] = position(point);
        context.beginPath();
        context.arc(x, y, 13, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
        context.strokeStyle = "#fff";
        context.lineWidth = 2;
        context.stroke();
        context.fillStyle = "#fff";
        context.font = "bold 12px system-ui";
        context.textBaseline = "middle";
        context.textAlign = "center";
        context.fillText(label, x, y + 1);
      }

      if (line.length) {
        if (showRoute) {
          context.beginPath();
          context.moveTo(...position(line[0]));
          for (const point of line.slice(1)) context.lineTo(...position(point));
          context.lineCap = "round";
          context.lineJoin = "round";
          context.strokeStyle = "#fff";
          context.lineWidth = 9;
          context.stroke();
          context.strokeStyle = "#07966e";
          context.lineWidth = 5;
          context.stroke();
        }
        marker(line[0], "#097d5d", "A");
        marker(line[line.length - 1], "#16283d", "B");
      }
      if (driverPosition) marker(driverPosition, "#1976c6", "◆");
    }

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [route, driverPosition, showRoute]);

  return <canvas ref={ref} aria-hidden="true" className="map-fallback-route" />;
}
