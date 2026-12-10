"use client";

import { MapPin, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { distance, euro, places, rideStatus, type DemoRide, type DemoRoute } from "@/lib/demo/model";

export function Status({ ride }: { ride: DemoRide }) {
  const tone = ride.status === "SEARCHING" ? "amber"
    : ride.authorization === "released" ? "slate" : "green";
  return <span className={`status status--${tone}`}><i />{rideStatus[ride.status]}</span>;
}

export function RouteSummary({ route }: { route: DemoRoute }) {
  return (
    <div className="route-summary">
      <span className="point point--start" />
      <span>{places[route.pickup].name}</span>
      <MapPin size={16} />
      <span>{places[route.dropoff].name}</span>
    </div>
  );
}

export function RouteMetric({ route }: { route: DemoRoute }) {
  return <>{distance.format(route.distanceKm)} km <span className="metric-dot">·</span> {route.durationMin} min</>;
}

export function Cabin({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="cabin">
      <div className="cabin-icon"><Icon size={23} /></div>
      <strong>{title}</strong>
      <div>{children}</div>
    </div>
  );
}

export function Fare({ fare }: { fare: number }) {
  return <strong className="fare">{euro.format(fare / 100)}</strong>;
}

