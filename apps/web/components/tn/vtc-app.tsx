"use client";

import type { VtcRole } from "@prisma/client";
import { ChartNoAxesColumnIncreasing, LayoutDashboard, LogOut, MapPin, Radio } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Workspace } from "@/lib/tn/model";
import { AccountForm } from "./account-form";
import { AccountSpace } from "./account-space";
import { KoursLoading } from "./kours-loading";
import { RevenueReportPanel } from "./revenue-report";
import { FranchisePanel } from "./franchise-panel";
import { Driver, Operations, Rider } from "./trip-panels";

const options = { "Content-Type": "application/json" };

export function VtcApp({ role, mapStyle, googleKey, googleMapId, roadRouting = false, adminSection = "operations" }: {
  role: VtcRole; mapStyle?: string; googleKey?: string; googleMapId?: string; roadRouting?: boolean; adminSection?: "operations" | "revenue" | "franchises";
}) {
  const workspaceUrl = `/api/v1/workspace?role=${role}`;
  const [data, setData] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const result = await fetch(workspaceUrl, { cache: "no-store" });
      const body = await result.json();
      if (id !== request.current) return false;
      if (result.ok) { setData(body); return true; }
      if (result.status === 401) setData(null);
      else setError(body.error || "Service indisponible.");
    } catch {
      if (id === request.current) setError("Connexion indisponible.");
    } finally {
      if (id === request.current) setLoading(false);
    }
    return false;
  }, [workspaceUrl]);

  useEffect(() => { void refresh(); }, [refresh]);

  const accountId = data?.account.id;
  const driverAccount = data?.account.role === "DRIVER";
  useEffect(() => {
    if (!accountId || !driverAccount) return;
    const activity = () => {
      if (document.visibilityState !== "visible") return;
      void fetch(workspaceUrl, { method: "POST", headers: options, body: JSON.stringify({ action: "activity" }) }).catch(() => {});
    };
    activity();
    document.addEventListener("visibilitychange", activity);
    return () => document.removeEventListener("visibilitychange", activity);
  }, [accountId, driverAccount, workspaceUrl]);
  useEffect(() => {
    if (!accountId) return;
    const sync = () => { if (!pending.current) void refresh(); };
    let conn: EventSource;
    let retry: number | undefined;
    const connect = () => {
      retry = undefined;
      conn = new EventSource("/api/v1/events");
      conn.onopen = () => setLive(true);
      conn.onerror = () => {
        setLive(false);
        if (conn.readyState === EventSource.CLOSED && retry === undefined) retry = window.setTimeout(connect, 5000);
      };
      conn.addEventListener("refresh", sync);
    };
    connect();
    const timer = window.setInterval(sync, 7000);
    window.addEventListener("focus", sync);
    return () => {
      conn.close();
      window.clearTimeout(retry);
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      setLive(false);
    };
  }, [accountId, refresh]);

  async function send(endpoint: "session" | "workspace", body: Record<string, unknown>) {
    if (pending.current) return false;
    pending.current = true;
    ++request.current;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint === "workspace" ? workspaceUrl : "/api/v1/session", {
        method: "POST", headers: options, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401 && endpoint === "workspace") setData(null);
        setError(result.error || "Action indisponible.");
        return false;
      }
      if (endpoint === "workspace") setData(result);
      else if (body.action === "logout") setData(null);
      else return await refresh();
      return true;
    } catch {
      setError("Connexion momentanément indisponible.");
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const current = data?.account.role;
  const label = current === "PASSENGER" ? "Passager" : current === "DRIVER" ? "Chauffeur" : current === "OPERATOR" ? "Exploitant" : "Super Admin";
  const operationsPath = current === "OPERATOR" ? "/franchise" : "/super-admin";
  const roleProps = data ? { data, busy, mapStyle, googleKey, googleMapId, roadRouting,
    act: (body: Record<string, unknown>) => send("workspace", body) } : null;
  return <>
    <header className="site-header">
      <div className="header-inner tn-header">
        <a href="/" className="brand" aria-label="Kours, accueil"><img src="/api/demo/brand/logo" alt="Kours" width="140" height="40" /></a>
        {current ? <span className="status status--green">{label}</span> : <span className="header-location"><MapPin size={17} /> France</span>}
        <div className="header-meta">{data && <><span className="tn-live"><Radio size={15} /> {live ? "En direct" : "Actualisation"}</span>
          {current !== "DRIVER" && <button type="button" className="button secondary" disabled={busy} onClick={() => void send("session", { action: "logout" })}><LogOut size={17} /> Déconnexion</button>}</>}</div>
      </div>
    </header>
    <main className="main">
      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading || (busy && !roleProps) ? <KoursLoading /> : !roleProps ? <AccountForm role={role} submit={(body) => send("session", body)} busy={busy} /> :
        current === "PASSENGER" ? <AccountSpace role="PASSENGER"><Rider {...roleProps} /></AccountSpace> :
        current === "DRIVER" ? <AccountSpace role="DRIVER">{(section, navigate) => <Driver {...roleProps}
          section={section} navigate={navigate} logout={() => void send("session", { action: "logout" })} />}</AccountSpace> :
          <div className="tn-admin-shell">
            <nav className="panel tn-admin-nav" aria-label="Navigation opérations">
              <Link href={operationsPath} aria-current={adminSection === "operations" ? "page" : undefined}><LayoutDashboard size={18} /> Opérations</Link>
              <Link href={operationsPath + "/rapport-ca"} aria-current={adminSection === "revenue" ? "page" : undefined}><ChartNoAxesColumnIncreasing size={18} /> Rapport CA</Link>
              {current === "ADMIN" && <Link href="/super-admin/franchises" aria-current={adminSection === "franchises" ? "page" : undefined}>
                <MapPin size={18} /> Franchises
              </Link>}
            </nav>
            <div className="tn-admin-content">
              {adminSection === "revenue" ? <RevenueReportPanel /> : adminSection === "franchises" ? <FranchisePanel /> : <Operations {...roleProps} />}
            </div>
          </div>}
    </main>
    <footer className="site-footer"><span>Kours · France</span><span>Île-de-France · Pilote</span></footer>
  </>;
}
