import { isAssignedRide, places, type Coordinate, type DemoRide } from "@/lib/demo/model";

export function demoDriverPosition(ride: DemoRide, now: number): Coordinate | undefined {
  if (!isAssignedRide(ride)) return;
  const pickup = places[ride.pickup].coordinate;
  if (ride.status === "DRIVER_ARRIVED") return pickup;

  if (ride.status === "IN_PROGRESS") {
    const elapsed = Math.max(0, now - (ride.events.at(-1)?.at ?? now));
    const progress = Math.min(1, elapsed / 30_000) * (ride.line.length - 1);
    const step = Math.min(ride.line.length - 2, Math.floor(progress));
    const fraction = progress - step;
    const start = ride.line[step];
    const end = ride.line[step + 1];
    return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
  }

  const remaining = 1 - Math.min(0.93, Math.max(0, now - (ride.assignedAt ?? now)) / 35_000);
  return [pickup[0] - 0.008 * remaining, pickup[1] + 0.003 * remaining];
}
