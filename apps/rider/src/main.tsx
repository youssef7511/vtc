import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Geolocation } from "@capacitor/geolocation";
import { Capacitor } from "@capacitor/core";
import { LogOut } from "lucide-react";
import { AccountForm } from "@/components/tn/account-form";
import { AccountSpace } from "@/components/tn/account-space";
import { KoursLoading } from "@/components/tn/kours-loading";
import { Rider } from "@/components/tn/trip-panels";
import { ApiError } from "@/lib/tn/client";
import type { RoadRoute } from "@/lib/tn/maps";
import type { Point, Stop, Workspace } from "@/lib/tn/model";
import type { AccountHistory } from "@/lib/tn/account-reports-model";
import logo from "../../../branding/logo-kours.svg";
import mapWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import "../../web/app/globals.css";
import "./native.css";
import { riderRequest } from "./request";

document.body.classList.toggle("kours-native", Capacitor.isNativePlatform());

function App() {
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const writing = useRef(false);
  const searchPlaces = useCallback(async (query: string, signal: AbortSignal) => {
    const result = await riderRequest<{ places: Stop[] }>("maps", token, { action: "search", query }, signal);
    return result.places;
  }, [token]);
  const requestRoute = useCallback(async (pickup: Point, dropoff: Point, signal: AbortSignal) => {
    const result = await riderRequest<{ route: RoadRoute }>("maps", token, { action: "route", pickup, dropoff }, signal);
    return result.route;
  }, [token]);
  const accountTrips = useCallback((query: string, signal: AbortSignal) =>
    riderRequest<AccountHistory>(`account-trips?${query}`, token, undefined, signal), [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    async function refresh() {
      try {
        const current = await riderRequest<Workspace>("workspace", token);
        if (!cancelled && !writing.current) setData(current);
      } catch (error) {
        if (!cancelled && error instanceof ApiError && error.status === 401) {
          setToken(null); setData(null);
        }
      }
    }
    const timer = window.setInterval(() => { if (!document.hidden && !writing.current) void refresh(); }, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [token]);

  async function run(action: () => Promise<void>) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true); setError("");
    try { await action(); return true; }
    catch (error) { setError(error instanceof Error ? error.message : "Connexion indisponible."); return false; }
    finally { writing.current = false; setBusy(false); }
  }

  return <>
    <header className="site-header"><div className="header-inner tn-header"><img src={logo} width="140" height="40" alt="Kours" />
      {data && <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async () => {
        await riderRequest("session", token, { action: "logout" }); setToken(null); setData(null);
      })}><LogOut size={17} /> Déconnexion</button>}</div></header>
    <main className="main">
      {error && <div className="error-banner" role="alert">{error}</div>}
      {data ? <AccountSpace role="PASSENGER" request={accountTrips} logo={logo}>
        <Rider data={data} busy={busy} mapWorker={mapWorker} mapStyle={import.meta.env.VITE_KOURS_MAP_STYLE} logo={logo}
        searchPlaces={searchPlaces} requestRoute={requestRoute} deviceLocation={async () => {
        if (Capacitor.isNativePlatform()) await Geolocation.requestPermissions();
        const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 });
        return { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
      }} act={(body) => run(async () => setData(await riderRequest<Workspace>("workspace", token, body)))} />
      </AccountSpace> : busy ? <KoursLoading logo={logo} label="Connexion à Kours…" /> :
        <AccountForm role="PASSENGER" busy={busy} submit={(body) => run(async () => {
          const response = await riderRequest<{ token: string; account: { role: string } }>("session", null, { ...body, client: "native" });
          if (response.account.role !== "PASSENGER") {
            await riderRequest("session", response.token, { action: "logout" });
            throw new Error("Connectez-vous avec un compte passager.");
          }
          setData(await riderRequest<Workspace>("workspace", response.token));
          setToken(response.token);
        })} />}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
