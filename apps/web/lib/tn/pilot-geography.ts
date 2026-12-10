import contours from "./ile-de-france.json";

export const pilotBounds = { west: 1.43, south: 48.11, east: 3.57, north: 49.25 };
export const pilotDepartments = contours.map(({ code, name }) => ({ code, name }));

function insideRing(lng: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > lat) !== (by > lat) && lng < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function pickupDepartment({ lat, lng }: { lat: number; lng: number }) {
  if (lat < pilotBounds.south || lat > pilotBounds.north || lng < pilotBounds.west || lng > pilotBounds.east) return undefined;
  return contours.find(({ geometry }) => {
    const polygons = geometry.type === "Polygon"
      ? [geometry.coordinates as number[][][]] : geometry.coordinates as unknown as number[][][][];
    return polygons.some(([outer, ...holes]) => insideRing(lng, lat, outer) && holes.every((hole) => !insideRing(lng, lat, hole)));
  })?.code;
}

export const inPilot = (point: { lat: number; lng: number }) => !!pickupDepartment(point);
