"use client";

import { ArrowDownUp, ArrowRight, CarFront, Check, CircleHelp, CreditCard, FileText, MapPin, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import {
  demoRoute, driver, isActiveRide, places, rideStatus,
  type DemoAction, type DemoSnapshot, type PlaceId,
} from "@/lib/demo/model";
import { Cabin, Fare, RouteMetric, Status } from "./demo-shared";
import { TripFlow } from "./trip-flow";
import { DemoDocument } from "./demo-document";
import { RideMap } from "./ride-map";
import { demoDriverPosition } from "./vehicle-position";

interface Props {
  snapshot: DemoSnapshot;
  now: number;
  busy: boolean;
  act: (action: DemoAction) => Promise<boolean>;
}

function PlaceField({ id, label, value, onChange }: {
  id: string; label: string; value: PlaceId; onChange: (place: PlaceId) => void;
}) {
  return (
    <label className="place-field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as PlaceId)}>
        {Object.entries(places).map(([key, place]) => <option key={key} value={key}>{place.name}</option>)}
      </select>
    </label>
  );
}

export function RiderPanel({ snapshot, now, busy, act }: Props) {
  const [pickup, setPickup] = useState<PlaceId>(snapshot.quote?.pickup ?? "republique");
  const [dropoff, setDropoff] = useState<PlaceId>(snapshot.quote?.dropoff ?? "bastille");
  const [draft, setDraft] = useState(false);
  const [documentOpen, setDocumentOpen] = useState(false);
  const ride = snapshot.rides[0];
  const showingRide = ride && (isActiveRide(ride) || (!draft && !snapshot.quote));
  const quote = snapshot.quote?.pickup === pickup && snapshot.quote.dropoff === dropoff &&
    snapshot.quote.expiresAt > now ? snapshot.quote : null;
  const preview = useMemo(() => pickup === dropoff ? null : demoRoute(pickup, dropoff), [pickup, dropoff]);
  const route = showingRide ? ride : quote ?? preview;
  const vehicle = showingRide ? demoDriverPosition(ride, now) : undefined;

  function newRide() {
    setDraft(true);
    setDocumentOpen(false);
  }

  const title = showingRide ? ({
    SEARCHING: "Recherche d’un chauffeur",
    DRIVER_EN_ROUTE: "Nadia est en route",
    DRIVER_ARRIVED: "Votre chauffeur est arrivé",
    IN_PROGRESS: "Votre course est en cours",
    PAID: "Vous êtes arrivé !",
  }[ride.status as string] ?? rideStatus[ride.status]) : quote ? "Confirmer la course" : "Où allons-nous ?";

  return (
    <>
      <div className="section-heading">
        <div><h1>Réserver une course</h1><p>Votre trajet à Paris, au tarif annoncé.</p></div>
        <TripFlow active={showingRide ? 2 : quote ? 1 : 0} />
      </div>
      <div className="booking-grid">
        <section className="panel passenger-card">
          <div className="panel-title">
            <div className="square-icon"><MapPin size={22} /></div>
            {showingRide && <Status ride={ride} />}
          </div>
          <h2>{title}</h2>

          {!showingRide && (
            <form onSubmit={async (event) => {
              event.preventDefault();
              if (quote) {
                if (await act({ action: "book", quoteId: quote.id })) setDraft(false);
              } else {
                await act({ action: "quote", pickup, dropoff });
              }
            }}>
              <div className="place-picker">
                <div className="place-rail"><span className="point point--start" /><span /><MapPin size={17} /></div>
                <div className="place-fields">
                  <PlaceField id="rider-pickup" label="Départ" value={pickup} onChange={setPickup} />
                  <PlaceField id="rider-dropoff" label="Destination" value={dropoff} onChange={setDropoff} />
                </div>
                <button type="button" className="button icon-button swap" aria-label="Inverser les adresses" onClick={() => {
                  setPickup(dropoff);
                  setDropoff(pickup);
                }}><ArrowDownUp size={19} /></button>
              </div>

              {quote ? (
                <>
                  <div className="fare-card">
                    <div className="cabin-icon"><CarFront size={27} /></div>
                    <div><strong>Éco</strong><small><RouteMetric route={quote} /></small></div>
                    <div className="fare-side"><Fare fare={quote.fareCents} /><small>Tarif fixe</small></div>
                  </div>
                  <div className="payment-row"><CreditCard size={21} /><span>Visa •••• 4242</span><span className="muted">Carte de test</span></div>
                </>
              ) : preview ? (
                <div className="estimate"><ShieldCheck size={19} /><span>Tarif fixe avant réservation</span><small><RouteMetric route={preview} /></small></div>
              ) : (
                <p className="form-help" role="status">Choisissez deux adresses différentes.</p>
              )}

              <button className="button primary wide" disabled={busy || !preview || snapshot.bookingsPaused}>
                {quote ? "Réserver" : "Voir le tarif"}<ArrowRight size={19} />
              </button>
              {snapshot.bookingsPaused && <p className="form-help" role="status">Les réservations sont en pause.</p>}
            </form>
          )}

          {showingRide && (
            <>
              <div className="compact-journey">
                <span>{places[ride.pickup].name}</span><ArrowRight size={16} /><span>{places[ride.dropoff].name}</span>
              </div>
              {ride.status === "SEARCHING" && (
                <Cabin icon={CarFront} title="Demande envoyée">
                  Passez en mode Chauffeur pour répondre à l’offre.
                </Cabin>
              )}
              {vehicle && (
                <div className="fare-card driver-card">
                  <div className="avatar">NB</div>
                  <div><strong>{driver.name}</strong><small>{driver.vehicle} · {driver.plate}</small></div>
                  <div className="fare-side"><strong>★ {driver.rating}</strong></div>
                </div>
              )}
              {snapshot.riderPin && (
                <div className="pickup-code"><span>Code de prise en charge</span><strong>{snapshot.riderPin}</strong></div>
              )}
              {ride.status === "PAID" && (
                <Cabin icon={Check} title="Paiement simulé">
                  <Fare fare={ride.fareCents} />
                </Cabin>
              )}
              {!isActiveRide(ride) && ride.status !== "PAID" && (
                <Cabin icon={CircleHelp} title="Autorisation libérée">
                  Vous pouvez demander une nouvelle course.
                </Cabin>
              )}
              {ride.status === "PAID" && <button type="button" className="button primary wide" onClick={() => setDocumentOpen(true)}><FileText size={18} /> Voir le reçu</button>}
              {!isActiveRide(ride) && <button type="button" className="button secondary wide" onClick={newRide}>Nouvelle course<ArrowRight size={18} /></button>}
              {isActiveRide(ride) && ride.status !== "IN_PROGRESS" && <button type="button" className="button secondary wide" disabled={busy} onClick={() => void act({ action: "cancelRider", rideId: ride.id })}>Annuler la réservation</button>}
            </>
          )}
        </section>
        <section className="panel map-panel">
          <div className="map-panel-top"><div><span className="map-panel-icon"><MapPin size={18} /></span><strong>Votre itinéraire</strong></div>{route && <span className="route-metric"><RouteMetric route={route} /></span>}</div>
          <RideMap route={route} driverPosition={vehicle} />
          {route && (
            <div className="map-panel-bottom">
              <span><span className="point point--start" />{places[route.pickup].name}</span>
              <ArrowRight size={16} className="map-bottom-arrow" />
              <span><MapPin size={17} />{places[route.dropoff].name}</span>
            </div>
          )}
        </section>
      </div>
      {documentOpen && ride?.status === "PAID" && <DemoDocument kind="receipt" ride={ride} onClose={() => setDocumentOpen(false)} />}
    </>
  );
}
