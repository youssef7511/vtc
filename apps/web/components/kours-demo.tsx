"use client";

import { CarFront, LayoutGrid, MapPin, RotateCcw, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { DemoAction, DemoSnapshot, DemoView } from "@/lib/demo/model";
import { DriverPanel } from "./driver-panel";
import { OperationsPanel } from "./operations-panel";
import { RiderPanel } from "./rider-panel";

const views = [
  { id: "passager", label: "Passager", href: "/demo", icon: UserRound },
  { id: "chauffeur", label: "Chauffeur", href: "/demo?vue=chauffeur", icon: CarFront },
  { id: "operations", label: "Opérations", href: "/demo?vue=operations", icon: LayoutGrid },
] as const;

export function KoursDemo({ initialView: view, initialSnapshot }: {
  initialView: DemoView;
  initialSnapshot: DemoSnapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revisionKey, setRevisionKey] = useState(0);

  useEffect(() => {
    setSnapshot((current) => initialSnapshot.revision >= current.revision ? initialSnapshot : current);
    setError("");
  }, [initialSnapshot]);

  useEffect(() => {
    const controller = new AbortController();
    setNow(Date.now());
    const poll = window.setInterval(async () => {
      setNow(Date.now());
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch("/api/demo", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const result: DemoSnapshot = await response.json();
        setSnapshot((current) => result.revision >= current.revision ? result : current);
      } catch {
        // The next poll retries after a temporary disconnect.
      }
    }, 1000);

    return () => {
      window.clearInterval(poll);
      controller.abort();
    };
  }, []);

  async function act(action: DemoAction) {
    if (busy) return false;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error ?? "Impossible d’enregistrer cette action.");
        return false;
      }
      const result: DemoSnapshot = await response.json();
      setSnapshot((current) => result.revision >= current.revision ? result : current);
      setNow(Date.now());
      if (action.action === "reset") setRevisionKey((current) => current + 1);
      return true;
    } catch {
      setError("Connexion momentanément indisponible.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const effectiveNow = now || snapshot.rides[0]?.bookedAt || 0;
  const props = { snapshot, now: effectiveNow, busy, act };

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link href="/demo" className="brand" aria-label="Kours, accueil"><img src="/api/demo/brand/logo" alt="Kours" width="140" height="40" /></Link>
          <nav className="role-nav" aria-label="Espaces Kours">
            {views.map(({ id, icon: Icon, label, href }) => (
              <Link key={id} href={href} prefetch={false} aria-current={view === id ? "page" : undefined} className={view === id ? "current" : ""}>
                <Icon size={18} strokeWidth={2} /><span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="header-meta"><span className="header-location"><MapPin size={16} /> Paris</span><span className="demo-tag">Démo locale</span></div>
        </div>
      </header>
      <main className="main" key={revisionKey}>
        {error && <div className="error-banner" role="alert">{error}</div>}
        {view === "passager" && <RiderPanel {...props} />}
        {view === "chauffeur" && <DriverPanel {...props} />}
        {view === "operations" && <OperationsPanel {...props} />}
      </main>
      <footer className="site-footer">
        <span>Kours · Démonstration</span>
        <button type="button" disabled={busy} onClick={() => {
          if (window.confirm("Réinitialiser les courses et les réglages de la démo ?")) void act({ action: "reset" });
        }}><RotateCcw size={15} /> Réinitialiser la démo</button>
      </footer>
    </>
  );
}
