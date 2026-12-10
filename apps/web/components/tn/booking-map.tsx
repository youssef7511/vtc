"use client";

import { Crosshair, MoveDownLeft, MoveUpRight, Navigation, X } from "lucide-react";
import { useEffect, useRef, type ComponentProps } from "react";
import { TripMap } from "./trip-map";

type TripMapProps = ComponentProps<typeof TripMap>;

export function BookingMap({ expanded, open, close, metric, map, pickLabel, canLocate, locating, locationMessage, locate }: {
  expanded: boolean; open: () => void; close: () => void; metric: string; map: TripMapProps; pickLabel?: string;
  canLocate: boolean; locating: boolean; locationMessage?: string; locate: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (expanded && !dialog.current?.open) dialog.current?.showModal();
  }, [expanded]);

  return <section className="panel map-panel tn-booking-map" aria-label="Carte de l’itinéraire">
    <div className="map-panel-top">
      <div><span className="map-panel-icon"><Navigation size={17} /></span><strong>Itinéraire</strong></div>
      <span className="route-metric">{metric}</span>
    </div>
    <div className="tn-map-preview">
      {!expanded && <TripMap {...map} onPick={undefined} userPosition={undefined} preview />}
      <button className="tn-map-expand" type="button" onClick={open} aria-label="Agrandir la carte" aria-haspopup="dialog">
        <MoveUpRight size={17} /><MoveDownLeft size={17} />
      </button>
    </div>
    {expanded && <dialog ref={dialog} className="tn-map-dialog panel" aria-labelledby="tn-map-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="tn-map-dialog-top">
        <div><h2 id="tn-map-title">Carte du trajet</h2>{pickLabel && <p className="form-help">{pickLabel}</p>}</div>
        <button type="button" className="tn-icon-button" onClick={close} aria-label="Fermer la carte"><X size={22} /></button>
      </div>
      <TripMap {...map} />
      {(canLocate || locationMessage) && <div className="tn-map-dialog-footer">
        {canLocate && <button type="button" className="button secondary" onClick={locate} disabled={locating}>
          <Crosshair size={17} /> {locating ? "Localisation…" : "Afficher ma position"}
        </button>}
        {locationMessage && <p className="form-help" role="status">{locationMessage}</p>}
      </div>}
    </dialog>}
  </section>;
}
