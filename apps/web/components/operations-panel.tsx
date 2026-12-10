"use client";

import { ArrowRight, CarFront, Check, ChevronRight, ClipboardCheck, MapPin, Pause, Play, Radio, Route } from "lucide-react";
import { useState } from "react";
import {
  clock, driver, euro, isActiveRide, isAssignedRide, passenger, places, rideStatus,
  type DemoAction, type DemoRide, type DemoSnapshot,
} from "@/lib/demo/model";
import { RouteSummary, Status } from "./demo-shared";
import { RideMap } from "./ride-map";
import { demoDriverPosition } from "./vehicle-position";

interface Props {
  snapshot: DemoSnapshot;
  now: number;
  busy: boolean;
  act: (action: DemoAction) => Promise<boolean>;
}

function Stats({ snapshot, activeCount }: { snapshot: DemoSnapshot; activeCount: number }) {
  const stats = [
    { label: "Courses actives", value: activeCount, icon: Route },
    { label: "Chauffeurs en ligne", value: Number(snapshot.driverOnline), icon: CarFront },
    { label: "Dossiers à vérifier", value: Number(!snapshot.documentsApproved), icon: ClipboardCheck },
  ];

  return (
    <div className="operations-stats">
      {stats.map(({ label, value, icon: Icon }) => (
        <div className="panel stat" key={label}><div className="cabin-icon"><Icon size={23} /></div><div><span>{label}</span><strong>{value}</strong></div></div>
      ))}
    </div>
  );
}

function TripDetail({ ride, busy, act }: { ride: DemoRide; busy: boolean; act: Props["act"] }) {
  return (
    <section className="trip-detail" aria-label="Détail de la course">
      <div className="trip-detail-title"><h3>{ride.id}</h3><Status ride={ride} /></div>
      <RouteSummary route={ride} />
      <dl className="trip-meta">
        <div><dt>Passager</dt><dd>{passenger}</dd></div>
        <div><dt>Chauffeur</dt><dd>{ride.assignedAt ? driver.name : "En attente"}</dd></div>
        <div><dt>Tarif</dt><dd>{euro.format(ride.fareCents / 100)}</dd></div>
        <div><dt>Paiement simulé</dt><dd>{({ held: "Autorisé", released: "Libéré", captured: "Capturé" })[ride.authorization]}</dd></div>
      </dl>
      <details className="timeline">
        <summary>Journal de la course</summary>
        <ol>
          {ride.events.map((event, index) => (
            <li key={`${event.status}-${index}`}><span>{rideStatus[event.status]}</span><time dateTime={new Date(event.at).toISOString()}>{clock.format(event.at)}</time></li>
          ))}
        </ol>
      </details>
      {isActiveRide(ride) && (
        <button type="button" className="button secondary wide danger" disabled={busy} onClick={() => void act({ action: "cancelOps", rideId: ride.id })}>
          {ride.status === "SEARCHING" ? "Arrêter la recherche" : "Annuler la course"}
        </button>
      )}
    </section>
  );
}

export function OperationsPanel({ snapshot, now, busy, act }: Props) {
  const active = snapshot.rides.filter(isActiveRide);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [selectedId, setSelectedId] = useState<string>();
  const visible = filter === "active" ? active : snapshot.rides;
  const selected = visible.find((ride) => ride.id === selectedId) ?? visible[0];
  const position = selected && isAssignedRide(selected) ? demoDriverPosition(selected, now) : undefined;

  return (
    <>
      <header className="section-heading operations-heading">
        <div><h1>Courses en direct</h1><p>Suivi des trajets et des chauffeurs à Paris.</p></div>
        <div className="operations-actions">
          <span className="location-chip"><MapPin size={16} /> Paris</span>
          <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "setBookingsPaused", paused: !snapshot.bookingsPaused })}>
            {snapshot.bookingsPaused ? <Play size={17} /> : <Pause size={17} />}
            {snapshot.bookingsPaused ? "Reprendre les réservations" : "Mettre les réservations en pause"}
          </button>
        </div>
      </header>
      <Stats snapshot={snapshot} activeCount={active.length} />
      <div className="operations-grid">
        <div className="operations-main">
          <section className="panel map-panel">
            <div className="map-panel-top">
              <div><span className="map-panel-icon"><Radio size={18} /></span><strong>Carte des courses</strong></div>
              <span className={`status status--${snapshot.bookingsPaused ? "amber" : "green"}`}><i />{snapshot.bookingsPaused ? "Réservations en pause" : "Réservations ouvertes"}</span>
            </div>
            <RideMap route={selected ?? null} driverPosition={position} />
          </section>
          <section className="panel verification-panel">
            <div className="panel-title"><span className="square-icon"><ClipboardCheck size={22} /></span><h2>Vérification chauffeur</h2></div>
            <div className="verification-row">
              <div className="avatar">MA</div>
              <div><strong>Mehdi A.</strong><small>Carte professionnelle VTC · Dossier de test</small></div>
              <button type="button" className={`button ${snapshot.documentsApproved ? "approved" : "secondary"}`} disabled={busy || snapshot.documentsApproved} onClick={() => void act({ action: "approveDocuments" })}>
                {snapshot.documentsApproved ? <><Check size={17} /> Approuvé</> : <>Approuver <ArrowRight size={17} /></>}
              </button>
            </div>
          </section>
        </div>
        <section className="panel dispatch-panel">
          <header className="dispatch-top"><h2>Courses</h2><div className="filter" aria-label="Filtrer les courses">
            <button type="button" aria-pressed={filter === "active"} onClick={() => setFilter("active")}>Actives</button>
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Toutes</button>
          </div></header>
          {visible.length > 0 ? (
            <>
              <ul className="trip-list">
                {visible.map((ride) => (
                  <li key={ride.id}>
                    <button type="button" className={ride.id === selected?.id ? "selected" : ""} aria-pressed={ride.id === selected?.id} onClick={() => setSelectedId(ride.id)}>
                      <div><strong>{ride.id}</strong><small>{places[ride.pickup].name} → {places[ride.dropoff].name}</small></div><ChevronRight size={17} />
                    </button>
                  </li>
                ))}
              </ul>
              {selected && <TripDetail ride={selected} busy={busy} act={act} />}
            </>
          ) : (
            <div className="dispatch-empty"><div className="cabin-icon"><Route size={27} /></div><strong>Aucune course {filter === "active" ? "active" : "enregistrée"}</strong><p>Les réservations apparaîtront ici.</p></div>
          )}
        </section>
      </div>
    </>
  );
}
