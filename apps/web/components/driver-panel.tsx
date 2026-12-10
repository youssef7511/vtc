"use client";

import { ArrowRight, CarFront, Check, FileText, MapPin, Navigation, Power, Timer } from "lucide-react";
import { useState } from "react";
import {
  driver, isAssignedRide, passenger, places, rideStatus, type DemoAction, type DemoSnapshot,
} from "@/lib/demo/model";
import { Cabin, Fare, RouteMetric, RouteSummary, Status } from "./demo-shared";
import { DemoDocument } from "./demo-document";
import { RideMap } from "./ride-map";
import { demoDriverPosition } from "./vehicle-position";

interface Props {
  snapshot: DemoSnapshot;
  now: number;
  busy: boolean;
  act: (action: DemoAction) => Promise<boolean>;
}

export function DriverPanel({ snapshot, now, busy, act }: Props) {
  const [pin, setPin] = useState("");
  const [documentOpen, setDocumentOpen] = useState(false);
  const ride = snapshot.rides[0];
  const active = ride && isAssignedRide(ride);
  const offer = ride && ride.status === "SEARCHING" && snapshot.driverOnline;
  const route = ride && (offer || active) ? ride : null;
  const position = active ? demoDriverPosition(ride, now) : snapshot.driverOnline ? places.republique.coordinate : undefined;

  return (
    <>
      <header className="section-heading">
        <div><h1>Espace chauffeur</h1><p>Vos offres et votre course en temps réel.</p></div>
        <div className="identity"><div className="avatar">NB</div><div><strong>{driver.name}</strong><small>{driver.vehicle}</small></div></div>
      </header>
      <div className="booking-grid">
        <section className="panel driver-panel">
          <div className="driver-panel-header">
            <div><span className="driver-icon"><CarFront size={24} /></span><strong>Disponibilité</strong></div>
            <button type="button" className={`online-switch ${snapshot.driverOnline ? "is-online" : ""}`} role="switch" aria-label="Disponibilité chauffeur" aria-checked={snapshot.driverOnline} disabled={busy || active} onClick={() => void act({ action: "driverOnline", online: !snapshot.driverOnline })}>
              {snapshot.driverOnline ? "En ligne" : "Hors ligne"}<span />
            </button>
          </div>

          <div className="driver-panel-body">
            {offer ? (
              <>
                <div className="offer-heading"><h2>Nouvelle course</h2><span className="timer"><Timer size={16} />{Math.max(0, Math.ceil((ride.offerExpiresAt - now) / 1000))} s</span></div>
                <div className="fare-card offer-fare">
                  <div><small>Gain garanti</small><Fare fare={ride.earningsCents} /></div>
                  <span><RouteMetric route={ride} /></span>
                </div>
                <RouteSummary route={ride} />
                <div className="offer-buttons">
                  <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "decline", rideId: ride.id })}>Refuser</button>
                  <button type="button" className="button primary" disabled={busy} onClick={() => void act({ action: "accept", rideId: ride.id })}>Accepter<ArrowRight size={19} /></button>
                </div>
              </>
            ) : active ? (
              <>
                <div className="offer-heading"><h2>{ride.status === "DRIVER_ARRIVED" ? "Prise en charge" : rideStatus[ride.status]}</h2><Status ride={ride} /></div>
                <div className="fare-card">
                  <div className="avatar">CM</div><div><strong>{passenger}</strong><small>{places[ride.pickup].name}</small></div>
                </div>
                <button type="button" className="button secondary wide" onClick={() => setDocumentOpen(true)}><FileText size={18} /> Justificatif de réservation</button>

                {ride.status === "ACCEPTED" && <button type="button" className="button primary wide" disabled={busy} onClick={() => void act({ action: "depart", rideId: ride.id })}>En route<Navigation size={18} /></button>}
                {ride.status === "DRIVER_EN_ROUTE" && <button type="button" className="button primary wide" disabled={busy} onClick={() => void act({ action: "arrive", rideId: ride.id })}>Je suis arrivé<Check size={18} /></button>}
                {ride.status === "DRIVER_ARRIVED" && (
                  <form onSubmit={async (event) => {
                    event.preventDefault();
                    if (await act({ action: "start", rideId: ride.id, pin })) setPin("");
                  }}>
                    <label className="pin-label" htmlFor="pickup-pin">Code passager</label>
                    <input id="pickup-pin" className="pin-input" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="0000" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} />
                    <button className="button primary wide" disabled={busy || pin.length !== 4}>Démarrer la course<ArrowRight size={18} /></button>
                  </form>
                )}
                {ride.status === "IN_PROGRESS" && <button type="button" className="button primary wide" disabled={busy} onClick={() => void act({ action: "finish", rideId: ride.id })}>Terminer la course<Check size={18} /></button>}
              </>
            ) : (
              <>
                <h2>{snapshot.driverOnline ? "Vous êtes disponible" : "Vous êtes hors ligne"}</h2>
                <Cabin icon={snapshot.driverOnline ? Check : Power} title={snapshot.driverOnline ? "En attente d’une offre" : "Disponibilité désactivée"}>
                  {snapshot.driverOnline ? "Les nouvelles demandes s’affichent ici." : "Passez en ligne pour recevoir des demandes."}
                </Cabin>
                {ride?.status === "PAID" && <div className="fare-card"><div><strong>Dernière course</strong><small>Gain simulé</small></div><div className="fare-side"><Fare fare={ride.earningsCents} /></div></div>}
                <button type="button" className={`button wide ${snapshot.driverOnline ? "secondary" : "primary"}`} disabled={busy} onClick={() => void act({ action: "driverOnline", online: !snapshot.driverOnline })}>
                  {snapshot.driverOnline ? "Passer hors ligne" : "Passer en ligne"}<Power size={18} />
                </button>
              </>
            )}
          </div>
        </section>
        <section className="panel map-panel">
          <div className="map-panel-top"><div><span className="map-panel-icon"><Navigation size={18} /></span><strong>Carte chauffeur</strong></div>{route && <span className="route-metric"><RouteMetric route={route} /></span>}</div>
          <RideMap route={route} driverPosition={position} />
          <div className="map-panel-bottom"><span><MapPin size={17} />{route ? places[route.pickup].name : "Paris · Zone de service"}</span></div>
        </section>
      </div>
      {documentOpen && active && <DemoDocument kind="booking" ride={ride} onClose={() => setDocumentOpen(false)} />}
    </>
  );
}
