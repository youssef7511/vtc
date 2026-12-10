"use client";

import { ArrowRight, CarFront, Check, Crosshair, MapPin, Navigation, Pause, Play, Route, ShieldCheck, Truck, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { driverCourseViews, type DriverSection } from "@/lib/tn/driver-navigation";
import { formatRouteEstimate, requestWebRoute, searchWebPlaces, type RequestRoadRoute, type SearchPlaces } from "@/lib/tn/maps";
import { active, assigned, distanceKm, formatCommission, hasFreshLocation, inPilot, paymentModes, paymentNames, samples, statusText,
  vehicleClasses, vehicleClassNames, type LiveTrip, type PaymentMode, type Point, type Stop, type VehicleClass, type Workspace } from "@/lib/tn/model";
import { formatEuro } from "@/lib/tn/revenue-model";
import { TripFlow } from "../trip-flow";
import { AccountTripsPanel } from "./account-trips-panel";
import { BookingMap } from "./booking-map";
import { TripMap, type MapConfig } from "./trip-map";
import { PlaceSearch } from "./place-search";
import { useRoadRoute } from "./use-road-route";

export type Send = (body: Record<string, unknown>) => Promise<boolean>;
type Props = { data: Workspace; act: Send; busy: boolean } & MapConfig;
type StopKind = "pickup" | "dropoff";
type StopChoice = { stop: Stop; query?: string };

const formatDate = (date: string) => new Date(date).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });

function tripStatus(trip: LiveTrip) {
  return statusText[trip.status] || trip.status;
}

function TripRoute({ trip }: { trip: Pick<LiveTrip, "pickup" | "dropoff"> }) {
  return <div className="route-summary"><span className="point" /><span>{trip.pickup.name}</span><MapPin size={17} /><span>{trip.dropoff.name}</span></div>;
}

function TripCard({ trip, children }: { trip: LiveTrip; children?: React.ReactNode }) {
  return <section className="panel passenger-card tn-trip">
    <span className={`status status--${active(trip.status) ? "green" : "slate"}`}><i />{tripStatus(trip)}</span>
    <TripRoute trip={trip} />
    <p className="form-help">Véhicule · <strong>{vehicleClassNames[trip.vehicleClass]}</strong>
      {trip.payment?.commissionBps != null && <> · Commission Kours {formatCommission(trip.payment.commissionBps)}</>}</p>
    {trip.payment && <p className="form-help">Paiement prévu · <strong>{paymentNames[trip.payment.method]}</strong></p>}
    {children}
  </section>;
}

export function Rider({ data, act, busy, deviceLocation, mapWorker, searchPlaces = searchWebPlaces, requestRoute, ...mapConfig }: Props & {
  deviceLocation?: () => Promise<Point & { accuracy: number }>; mapWorker?: string; searchPlaces?: SearchPlaces; requestRoute?: RequestRoadRoute;
}) {
  const current = data.trips.find((trip) => active(trip.status));
  const [pickupField, setPickup] = useState<StopChoice>({ stop: samples[0] });
  const [dropoffField, setDropoff] = useState<StopChoice>({ stop: samples[1] });
  const [pick, setPick] = useState<StopKind | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapMessage, setMapMessage] = useState("");
  const [userPosition, setUserPosition] = useState<Point | null>(null);
  const [method, setMethod] = useState<PaymentMode>("CASH");
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>("CLASSIC");
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const [review, setReview] = useState(false);
  const requestId = useRef<string | null>(null);
  const passengerLocationEnabled = data.passengerLocationEnabled !== false;
  const locationAllowed = useRef(passengerLocationEnabled);
  locationAllowed.current = passengerLocationEnabled;
  const pickup = pickupField.stop;
  const dropoff = dropoffField.stop;
  const from = current?.pickup ?? pickup;
  const to = current?.dropoff ?? dropoff;
  const directDistance = distanceKm(from, to);
  const roadRoute = useRoadRoute(from, to, requestRoute ?? (mapConfig.roadRouting ? requestWebRoute : undefined));
  const metric = formatRouteEstimate(from, to, roadRoute);

  function choose(kind: StopKind, stop: Stop) {
    if (!inPilot(stop)) {
      if (mapOpen) setMapMessage("Choisissez un point dans le Île-de-France.");
      else setMessage("Choisissez un point dans le Île-de-France.");
      return;
    }
    (kind === "pickup" ? setPickup : setDropoff)({ stop });
    requestId.current = null;
    setPick(null);
    setMapOpen(false);
    setMessage("");
  }

  function openMap(kind: StopKind | null) {
    setUserPosition(null);
    setMapMessage("");
    setPick(kind);
    setMapOpen(true);
  }

  async function locate(viewOnly = false) {
    if (!locationAllowed.current) return;
    setLocating(true);
    const tell = viewOnly ? setMapMessage : setMessage;
    tell("");
    try {
      const point = deviceLocation ? await deviceLocation() : await new Promise<Point & { accuracy: number }>((resolve, reject) => {
        if (!navigator.geolocation) return reject();
        navigator.geolocation.getCurrentPosition(({ coords }) => {
          resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
        }, reject, { enableHighAccuracy: true, timeout: 12000 });
      });
      if (!locationAllowed.current) return;
      if (!viewOnly && point.accuracy > 250) { tell("Position imprécise. Indiquez votre départ sur la carte."); return; }
      if (viewOnly) {
        setUserPosition({ lat: point.lat, lng: point.lng });
        if (!inPilot(point)) tell("Votre position est hors de la zone de réservation du Île-de-France.");
      } else choose("pickup", { lat: point.lat, lng: point.lng, name: "Ma position" });
    } catch { if (locationAllowed.current) tell("Position indisponible. Vérifiez le GPS et l’autorisation de localisation."); }
    finally { setLocating(false); }
  }

  return <>
    <div className="section-heading">
      <div><h1>Réserver une course</h1><p>Île-de-France</p></div>
      <TripFlow active={current ? 2 : review ? 1 : 0} />
    </div>
    <div className="booking-grid tn-booking-grid">
      {current ? <TripCard trip={current}>
        {current.driver && <div className="fare-card"><div className="square-icon"><CarFront size={19} /></div>
          <div><strong>{current.driver.name}</strong><small>{current.driver.vehicle} · {current.driver.plate}</small></div></div>}
        {current.operatorName && <p className="form-help">Exploitant · {current.operatorName}</p>}
        {current.pin && <div className="pickup-code"><span>Code de prise en charge</span><strong>{current.pin}</strong></div>}
        {current.status === "SEARCHING" && <p className="form-help">Votre chauffeur s’affichera dès qu’il aura accepté la course.</p>}
        {current.status !== "IN_PROGRESS" && <button type="button" className="button secondary wide" disabled={busy} onClick={() => void act({ action: "cancel", tripId: current.id })}>Annuler la demande</button>}
      </TripCard> : <section className="panel passenger-card tn-trip">
        <div className="square-icon"><MapPin size={23} /></div>
        <h2>{review ? "Confirmer la course" : "Où allons-nous ?"}</h2>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (!review) {
            if (pickupField.query !== undefined || dropoffField.query !== undefined) {
              setMessage("Sélectionnez une adresse proposée ou placez un repère sur la carte.");
              return;
            }
            if (directDistance < 0.05) {
              setMessage("Éloignez le départ de la destination.");
              return;
            }
            setMessage("");
            setReview(true);
            return;
          }
          requestId.current ??= crypto.randomUUID();
          if (await act({ action: "request", requestId: requestId.current, pickup, dropoff, method, vehicleClass })) {
            requestId.current = null;
            setReview(false);
          }
        }}>
          {review ? <>
            <TripRoute trip={{ pickup, dropoff }} />
            <div className="fare-card tn-fare-summary">
              <div className="cabin-icon"><CarFront size={25} /></div>
              <div><strong>{vehicleClassNames[vehicleClass]}</strong><small>{metric}</small></div>
              <div className="fare-side"><strong>À définir</strong><small>Tarif de la course</small></div>
            </div>
            <div className="payment-row"><Wallet size={19} /><span>{paymentNames[method]}</span></div>
          </> : <>
          {([["pickup", "Départ", pickupField, setPickup], ["dropoff", "Destination", dropoffField, setDropoff]] as const).map(([kind, label, field, setField]) =>
            <div key={kind} className="tn-stop">
              <PlaceSearch label={label} value={field.query ?? field.stop.name} query={field.query} search={searchPlaces}
                onChange={(text) => {
                  setField({ stop: field.stop, query: text === field.stop.name ? undefined : text });
                  requestId.current = null;
                  setMessage("");
                }}
                onSelect={(stop) => choose(kind, stop)} />
              <div className="tn-stop-actions">
                <select aria-label={`Lieu sélectionné · ${label}`}
                  value={field.query !== undefined ? "" : samples.includes(field.stop) ? String(samples.indexOf(field.stop)) : "selected"}
                  onChange={(event) => {
                    if (event.target.value !== "selected" && event.target.value !== "") choose(kind, samples[Number(event.target.value)]);
                  }}>
                  <option value="" disabled>Lieux prédéfinis</option>
                  {!samples.includes(field.stop) && <option value="selected">{field.stop.name}</option>}
                  {samples.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}
                </select>
                <button type="button" className="button secondary" aria-haspopup="dialog" onClick={() => openMap(kind)}><MapPin size={16} /> Sur la carte</button>
              </div>
            </div>)}
          {passengerLocationEnabled && <button type="button" className="button secondary" aria-busy={locating} disabled={locating} onClick={() => void locate()}>
            <Crosshair size={16} /> {locating ? "Recherche de votre position…" : "Utiliser ma position"}
          </button>}
          {message && <p className="form-help" role="status">{message}</p>}
          <fieldset className="tn-vehicles">
            <legend>Catégorie du véhicule</legend>
            <div className="tn-vehicle-options">
              {vehicleClasses.map((category) => {
                const Icon = category === "CLASSIC" ? CarFront : Truck;
                return <label key={category}>
                  <input type="radio" name="vehicle-class" value={category} checked={vehicleClass === category} onChange={() => {
                    setVehicleClass(category); requestId.current = null;
                  }} />
                  <Icon size={23} aria-hidden="true" />
                  <span><strong>{vehicleClassNames[category]}</strong><small>{category === "CLASSIC" ? "Voiture de ville" : "Véhicule plus spacieux"}</small></span>
                </label>;
              })}
            </div>
          </fieldset>
          <div className="tn-stop"><label>Moyen de paiement prévu<select value={method} onChange={(event) => {
            setMethod(event.target.value as PaymentMode); requestId.current = null;
          }}>{paymentModes.map((mode) => <option key={mode} value={mode}>{paymentNames[mode]}</option>)}</select></label></div>
          </>}
          {data.paused && <p className="form-help" role="status">Les demandes sont en pause.</p>}
          <button className="button primary wide" disabled={busy || (passengerLocationEnabled && locating) || (review && data.paused)}>
            {review ? "Réserver" : "Vérifier le trajet"} <ArrowRight size={18} />
          </button>
          {review && <button type="button" className="button secondary wide" disabled={busy} onClick={() => setReview(false)}>
            Modifier le trajet
          </button>}
        </form>
      </section>}
      <BookingMap metric={metric} expanded={mapOpen} open={() => openMap(current ? null : "dropoff")}
        close={() => { setMapOpen(false); setPick(null); }} canLocate={passengerLocationEnabled} locating={locating}
        locationMessage={mapMessage} locate={() => void locate(true)}
        pickLabel={pick ? `Touchez la carte pour choisir ${pick === "pickup" ? "le départ (A)" : "la destination (B)"}.` : undefined}
        map={{ config: mapConfig, pickup: from, dropoff: to, driver: current?.driver?.position,
          roadRoute, worker: mapWorker, userPosition: passengerLocationEnabled ? userPosition : null,
          onPick: pick && !current ? (point) => {
            if (inPilot(point)) setReview(false);
            choose(pick, { ...point, name: pick === "pickup" ? "Point de départ sur la carte" : "Destination sur la carte" });
          } : undefined }} />
    </div>
  </>;
}

function DriverTripPreview({ trip, config, position }: { trip: LiveTrip; config: MapConfig; position?: Point }) {
  const route = useRoadRoute(trip.pickup, trip.dropoff, config.roadRouting ? requestWebRoute : undefined);
  return <div className="tn-driver-trip-preview">
    <TripMap config={config} pickup={trip.pickup} dropoff={trip.dropoff} roadRoute={route} driver={position} preview />
    <p className="form-help">{formatRouteEstimate(trip.pickup, trip.dropoff, route)}</p>
  </div>;
}

export function Driver({ data, act, busy, section, navigate, logout, ...mapConfig }: Props & {
  section: DriverSection; navigate: (section: DriverSection) => void; logout: () => void;
}) {
  const current = data.trips.find((trip) => assigned(trip.status));
  const [previewOffer, setPreviewOffer] = useState("");
  const [pin, setPin] = useState("");
  const [gps, setGps] = useState("");
  const [position, setPosition] = useState<Point>();
  const [shareLocation, setShareLocation] = useState(false);
  const online = data.account.approved && data.account.online && !data.account.suspendedUntil;
  const available = online && data.account.acceptedPayments.length > 0;
  const sharing = data.driverLocationEnabled && online && shareLocation;

  useEffect(() => {
    if (!data.driverLocationEnabled || !online) {
      setShareLocation(false);
      return;
    }
    if (!sharing) return;
    if (!navigator.geolocation) { setGps("La localisation nécessite HTTPS et un navigateur compatible."); return; }
    let closed = false;
    let sentAt = 0;
    let controller: AbortController | undefined;
    const publish = async ({ coords, timestamp }: GeolocationPosition) => {
      if (closed) return;
      if (coords.accuracy > 250) { setGps("Position trop imprécise. Placez-vous à ciel ouvert."); return; }
      if (Date.now() - sentAt < 5000 || controller) return;
      sentAt = Date.now();
      const point = { lat: coords.latitude, lng: coords.longitude };
      setPosition(point);
      controller = new AbortController();
      try {
        const response = await fetch("/api/v1/workspace", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ action: "location", ...point, accuracy: coords.accuracy, capturedAt: Math.round(timestamp) }),
        });
        if (!closed) setGps(response.ok ? "" : "Position non transmise. Vérifiez la connexion et le GPS.");
      } catch {
        if (!closed) setGps("Connexion GPS à rétablir.");
      } finally { controller = undefined; }
    };
    const unavailable = () => { if (!closed) setGps("Position indisponible. Vérifiez l’autorisation de localisation."); };
    const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };
    const watch = navigator.geolocation.watchPosition(publish, unavailable, options);
    const verify = window.setInterval(() => {
      if (!document.hidden && Date.now() - sentAt > 20000) navigator.geolocation.getCurrentPosition(publish, unavailable, options);
    }, 10000);
    return () => {
      closed = true;
      controller?.abort();
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(verify);
    };
  }, [data.driverLocationEnabled, online, sharing]);

  const controls = {
    ACCEPTED: ["depart", "En route"],
    DRIVER_EN_ROUTE: ["arrive", "Je suis arrivé"],
    IN_PROGRESS: ["complete", "Terminer la course"],
  } as const;
  const next = current ? controls[current.status as keyof typeof controls] : undefined;
  const visibleOffer = data.offers.find((trip) => trip.id === previewOffer) ?? data.offers[0];

  if (section === "rapport") return <AccountTripsPanel report />;

  if (section === "compte") return <div className="tn-stack">
    <div className="section-heading"><div><h1>Compte</h1><p>{data.account.name} · {vehicleClassNames[data.account.vehicleClass]}</p></div></div>
    <section className="panel passenger-card">
      <h2>Paiements acceptés</h2>
      <div className="tn-payment-options">
        {paymentModes.map((mode) => <label key={mode}>
          <input type="checkbox" disabled={busy} checked={data.account.acceptedPayments.includes(mode)} onChange={(event) => {
            const methods = data.account.acceptedPayments.filter((item) => item !== mode);
            if (event.target.checked) methods.push(mode);
            void act({ action: "paymentPreferences", methods });
          }} />{paymentNames[mode]}
        </label>)}
      </div>
      {data.account.inactivityPolicy && <p className="form-help">Après 7 jours sans utilisation de Kours, la disponibilité est suspendue pendant 2 mois.</p>}
    </section>
    {data.driverLocationEnabled && online && <section className="panel passenger-card">
      <h2>Partage de position</h2>
      <p className="form-help" role="status">{sharing
        ? gps || (hasFreshLocation(data.account.locationAt) ? "Position partagée." : "Recherche de votre position…")
        : "Partage de position facultatif pendant votre course."}</p>
      <button type="button" className="button secondary" disabled={busy} onClick={() => {
        setGps("");
        setPosition(undefined);
        setShareLocation(!sharing);
        if (sharing) void act({ action: "clearLocation" });
      }}><Crosshair size={16} />{sharing ? "Arrêter le partage" : "Partager ma position"}</button>
    </section>}
    <div><button type="button" className="button secondary" disabled={busy} onClick={logout}>Déconnexion</button></div>
  </div>;

  if (section === "home") return <div className="tn-stack">
        <div className="section-heading"><div><h1>Espace chauffeur</h1><p>{data.account.name} · {vehicleClassNames[data.account.vehicleClass]}</p></div></div>
        <section className="panel driver-panel tn-driver-availability">
          <div className="driver-panel-header"><div><CarFront size={22} /><strong>Disponibilité</strong></div>
            <button type="button" className={`online-switch ${online ? "is-online" : ""}`} role="switch" aria-label="Disponibilité chauffeur" aria-checked={online}
              disabled={!data.account.approved || busy || !!current || !!data.account.suspendedUntil}
              onClick={() => { setGps(""); void act({ action: "online", online: !online }); }}>
              {online ? "En ligne" : "Hors ligne"}<span />
            </button></div>
          <div className="driver-panel-body">
            <h2>{data.account.suspendedUntil ? "Disponibilité suspendue" : !data.account.approved ? "Dossier en attente"
              : !online ? "Vous êtes hors ligne" : available ? "Prêt à recevoir des courses" : "En attente de disponibilité"}</h2>
            {data.account.suspendedUntil && <p className="form-help">Suspension pour inactivité jusqu’au {formatDate(data.account.suspendedUntil)}.</p>}
            <p className="form-help" role="status">{!data.account.approved ? "Les opérations vérifient votre autorisation et votre véhicule."
              : !online ? "Passez en ligne pour recevoir des demandes."
              : !available ? "Sélectionnez un moyen de paiement dans Compte."
              : "Les offres tiennent compte de votre véhicule et des paiements acceptés."}</p>
            <div className="tn-driver-checks">
              <span><Wallet size={16} /> {data.account.acceptedPayments.length} paiement{data.account.acceptedPayments.length === 1 ? "" : "s"}</span>
            </div>
          </div>
        </section>
        <section className="panel driver-panel">
          <div className="driver-panel-header"><div><Route size={22} /><strong>{current ? "Course en cours" : "Demandes de course"}</strong></div></div>
          <div className="driver-panel-body">
            {current ? <TripRoute trip={current} /> : <p role="status">{data.offers.length
              ? `${data.offers.length} demande${data.offers.length === 1 ? "" : "s"} disponible${data.offers.length === 1 ? "" : "s"}`
              : "Aucune demande disponible."}</p>}
            <button type="button" className="button secondary" onClick={() => navigate(current ? "en-cours" : "courses")}>
              {current ? "Ouvrir la course" : "Voir les demandes"} <ArrowRight size={17} />
            </button>
          </div>
        </section>
  </div>;

  return <div className="tn-stack">
    <div className="section-heading"><div><h1>Courses</h1></div></div>
    <div className="tn-segments" role="group" aria-label="Vues des courses">
      {driverCourseViews.map(([id, label]) => <button key={id} type="button" aria-pressed={section === id}
        onClick={() => navigate(id)}>{label}</button>)}
    </div>
    {section === "historique" && <AccountTripsPanel embedded />}
    {section === "en-cours" && (current ? <TripCard trip={current}>
          <DriverTripPreview trip={current} config={mapConfig} position={sharing ? position : undefined} />
          <p className="form-help">Passager · {current.rider}</p>
          {current.bookingProof && <details className="timeline">
            <summary>Justificatif de réservation préalable</summary>
            <p>{current.bookingProof.operatorName} · SIREN {current.bookingProof.siren} · REVTC {current.bookingProof.revtcRef}</p>
            <p>{current.bookingProof.contact}</p>
            <p>Passager · {current.bookingProof.passengerName} · {current.bookingProof.passengerPhone}</p>
            <p>Réservé le {new Date(current.bookingProof.bookedAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</p>
            <p>Prise en charge le {new Date(current.bookingProof.pickupAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · {current.bookingProof.pickup}</p>
          </details>}
          {next && <button type="button" className="button primary wide" disabled={busy} onClick={async () => {
            if (await act({ action: next[0], tripId: current.id }) && next[0] === "complete") navigate("historique");
          }}>{next[1]} <ArrowRight size={18} /></button>}
          {current.status === "DRIVER_ARRIVED" && <form onSubmit={async (event) => {
            event.preventDefault(); if (await act({ action: "start", tripId: current.id, pin })) setPin("");
          }}>
            <label className="pin-label" htmlFor="tn-driver-pin">Code passager</label>
            <input id="tn-driver-pin" className="pin-input" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} />
            <button className="button primary wide" disabled={busy || pin.length !== 4}>Démarrer la course</button>
          </form>}
        </TripCard> : <section className="panel tn-driver-empty">
          <div className="square-icon"><Route size={23} /></div><div><h2>Aucune course en cours</h2>
            <button type="button" className="button secondary" onClick={() => navigate("courses")}>Voir les demandes</button></div>
        </section>)}
    {section === "courses" && <>
        {data.offers.map((trip) => <TripCard key={trip.id} trip={trip}>
          {visibleOffer?.id === trip.id ? <DriverTripPreview trip={trip} config={mapConfig} /> :
            <button type="button" className="button secondary" onClick={() => setPreviewOffer(trip.id)}><Navigation size={16} /> Voir l’itinéraire</button>}
          <div className="offer-buttons">
            <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "decline", tripId: trip.id })}>Refuser</button>
            <button type="button" className="button primary" disabled={busy} onClick={async () => {
              if (await act({ action: "accept", tripId: trip.id })) navigate("en-cours");
            }}>Accepter</button>
          </div>
        </TripCard>)}
        {!data.offers.length && <section className="panel tn-driver-empty">
          <div className="square-icon"><Route size={23} /></div>
          <div><h2>Aucune demande disponible</h2><p className="form-help">{current ? "Terminez votre course en cours pour recevoir de nouvelles demandes." : available
            ? "Les nouvelles offres s’afficheront ici."
            : "Passez en ligne et choisissez au moins un moyen de paiement."}</p></div>
        </section>}
    </>}
  </div>;
}

export function Operations({ data, act, busy, ...mapConfig }: Props) {
  const [selected, setSelected] = useState("");
  const open = data.trips.filter((trip) => active(trip.status));
  const trip = data.trips.find((item) => item.id === selected) ?? open[0] ?? data.trips[0];
  const central = data.account.role === "ADMIN";
  return <>
    <div className="section-heading operations-heading"><div><h1>Opérations</h1><p>{data.account.operatorName ?? "Courses et chauffeurs en Île-de-France"}</p></div>
      {central && <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "setPaused", paused: !data.paused })}>
        {data.paused ? <Play size={18} /> : <Pause size={18} />}{data.paused ? "Reprendre les réservations" : "Mettre les réservations en pause"}
      </button>}
    </div>
    <div className="operations-stats">
      {([["Courses actives", open.length, Route], ["Chauffeurs en ligne", data.drivers.filter((item) => item.online).length, CarFront],
        ["Dossiers à vérifier", data.drivers.filter((item) => !item.approved).length, ShieldCheck]] as const).map(([label, value, Icon]) =>
        <div key={label} className="panel stat"><div className="cabin-icon"><Icon size={22} /></div><div><span>{label}</span><strong>{value}</strong></div></div>)}
    </div>
    <div className="operations-grid">
      <div className="tn-stack">
        {central && <section className="panel driver-panel" aria-labelledby="tn-passenger-location-setting">
          <div className="driver-panel-header">
            <div><Crosshair size={19} /><strong id="tn-passenger-location-setting">Géolocalisation passager</strong></div>
            <button type="button" className={`online-switch${data.passengerLocationEnabled ? " is-online" : ""}`}
              role="switch" aria-labelledby="tn-passenger-location-setting" aria-checked={data.passengerLocationEnabled}
              disabled={busy} onClick={() => void act({ action: "setPassengerLocation", enabled: !data.passengerLocationEnabled })}>
              {data.passengerLocationEnabled ? "Activée" : "Désactivée"}<span aria-hidden="true" />
            </button>
          </div>
          <div className="driver-panel-body">
            <p>Propose « Utiliser ma position » dans la réservation. La saisie et le repère manuel restent disponibles.</p>
          </div>
        </section>}
        <section className="panel map-panel">
          <div className="map-panel-top"><strong>Suivi des courses</strong><span className={`status status--${data.paused ? "amber" : "green"}`}>{data.paused ? "Réservations en pause" : "Réservations ouvertes"}</span></div>
          <TripMap config={mapConfig} pickup={trip?.pickup} dropoff={trip?.dropoff} driver={trip?.driver?.position} />
        </section>
        <section className="panel tn-history">
          <h2>Chauffeurs</h2>
          {!data.drivers.length && <p className="form-help">Aucun dossier chauffeur.</p>}
          {data.drivers.map((item) => <div className="tn-history-row" key={item.id}>
            <div><strong>{item.name}</strong><small>{item.vehicle} · {item.plate} · {item.permit}</small>
              {central && <select aria-label={`Catégorie de ${item.name}`} value={item.vehicleClass} disabled={busy}
                onChange={(event) => void act({ action: "setVehicleClass", accountId: item.id, vehicleClass: event.target.value })}>
                {vehicleClasses.map((category) => <option key={category} value={category}>{vehicleClassNames[category]}</option>)}
              </select>}</div>
            {item.suspendedUntil ? <div className="tn-driver-suspension"><span className="status status--amber">Suspendu jusqu’au {formatDate(item.suspendedUntil)}</span>
              {central && <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "liftSuspension", accountId: item.id })}>Lever la suspension</button>}</div> :
              item.approved ? <span className="status status--green"><Check size={14} /> Approuvé</span> :
              central ? <button type="button" className="button secondary" disabled={busy} onClick={() => void act({ action: "approve", accountId: item.id })}>Approuver</button>
                : <span className="status status--amber">En attente</span>}
          </div>)}
        </section>
        {central && <section className="panel tn-history">
          <h2>Messages de contact</h2>
          {!data.contacts.length && <p className="form-help">Aucun message.</p>}
          {data.contacts.map((item) => <div className="tn-history-row" key={item.id}>
            <details className="tn-contact-message">
              <summary>{item.subject} · {item.name}</summary>
              <p>{item.message}</p><a className="landing-text-link" href={`mailto:${item.email}`}>Répondre à {item.email}</a>
            </details>
            {!item.readAt && <button type="button" className="button secondary" disabled={busy}
              onClick={() => void act({ action: "readContact", contactId: item.id })}>Marquer comme lu</button>}
          </div>)}
        </section>}
      </div>
      <section className="panel dispatch-panel">
        <div className="dispatch-top"><h2>Courses</h2></div>
        {!data.trips.length && <p className="form-help">Les nouvelles demandes apparaîtront ici.</p>}
        <ul className="trip-list tn-trip-list">{data.trips.map((item) => <li key={item.id}>
          <button type="button" className={item.id === trip?.id ? "selected" : ""} aria-pressed={item.id === trip?.id} onClick={() => setSelected(item.id)}>
            <div><strong>{item.pickup.name} → {item.dropoff.name}</strong><small>{tripStatus(item)}</small></div><ArrowRight size={15} />
          </button>
        </li>)}</ul>
        {trip && <div className="trip-detail">
          <p className="form-help">{trip.rider} · {trip.driver?.name ?? "En attente d’un chauffeur"}</p>
          <p className="form-help">{vehicleClassNames[trip.vehicleClass]}
            {trip.payment?.commissionBps != null && <> · Commission Kours {formatCommission(trip.payment.commissionBps)}</>}</p>
          {trip.payment && <p className="form-help">{paymentNames[trip.payment.method]} · {trip.payment.amountCents === null
            ? "Montant à définir" : formatEuro(trip.payment.amountCents)}</p>}
          <details className="timeline"><summary>Journal de la course</summary><ol>{trip.events.map((event, index) =>
            <li key={index}>{event.action}<time>{new Date(event.at).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris" })}</time></li>)}</ol></details>
          {trip.status === "DRIVER_ARRIVED" && <button type="button" className="button secondary wide" disabled={busy} onClick={() => void act({ action: "renewPin", tripId: trip.id })}>Renouveler le code passager</button>}
          {active(trip.status) && <button type="button" className="button secondary danger wide" disabled={busy} onClick={() => {
            if (window.confirm("Annuler cette course ?")) void act({ action: "cancel", tripId: trip.id });
          }}>Annuler la course</button>}
        </div>}
      </section>
    </div>
  </>;
}
