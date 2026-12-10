"use client";

import { Download, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { clock, driver, passenger, type DemoRide } from "@/lib/demo/model";
import { Fare, RouteSummary } from "./demo-shared";

export function DemoDocument({ kind, ride, onClose }: {
  kind: "receipt" | "booking";
  ride: DemoRide;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const receipt = kind === "receipt";

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog className="trip-document" ref={dialog} onCancel={onClose} aria-labelledby="demo-document-title">
      <div className="document-card">
        <div className="document-top">
          <img src="/api/demo/brand/icon" width="45" height="45" alt="Kours" />
          <button type="button" className="button icon-button print-hide" aria-label="Fermer le document" onClick={onClose}><X size={21} /></button>
        </div>
        <p className="muted">{ride.id} · Démonstration</p>
        <h2 id="demo-document-title">{receipt ? "Reçu de la course" : "Justificatif de réservation"}</h2>
        <RouteSummary route={ride} />
        <dl className="document-details">
          <div><dt>Passager</dt><dd>{passenger}</dd></div>
          <div><dt>Chauffeur</dt><dd>{driver.name}</dd></div>
          <div><dt>Réservation</dt><dd>{clock.format(ride.bookedAt)}</dd></div>
          <div><dt>{receipt ? "Total payé (simulé)" : "Tarif réservé"}</dt><dd><Fare fare={ride.fareCents} /></dd></div>
        </dl>
        <button type="button" className="button primary print-hide" onClick={() => window.print()}><Download size={17} /> Imprimer ou enregistrer</button>
      </div>
    </dialog>
  );
}
