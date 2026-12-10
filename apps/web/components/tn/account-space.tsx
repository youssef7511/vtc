"use client";

import { ChartNoAxesColumnIncreasing, History, House, Menu, Route, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { driverSections, driverTab, type DriverSection } from "@/lib/tn/driver-navigation";
import { AccountTripsPanel, type AccountTripsRequest } from "./account-trips-panel";

type AccountSpaceProps = { role: "PASSENGER"; children: ReactNode; request?: AccountTripsRequest; logo?: string }
  | { role: "DRIVER"; children: (section: DriverSection, navigate: (section: DriverSection) => void) => ReactNode };

const driverIcons = { home: House, courses: Route, rapport: ChartNoAxesColumnIncreasing, compte: UserRound };

export function AccountSpace(props: AccountSpaceProps) {
  const [section, setSection] = useState<DriverSection>("home");
  const drawer = useRef<HTMLDialogElement>(null);
  const driver = props.role === "DRIVER";
  const items = driver ? driverSections.map(([id, label]) => ({ id, label, Icon: driverIcons[id] })) : [
    { id: "home", label: "Réserver", Icon: Route },
    { id: "historique", label: "Historique", Icon: History },
  ] as const;

  useEffect(() => {
    const readHash = () => {
      const hash = window.location.hash.slice(1);
      setSection(hash === "historique" || (driver && (hash === "courses" || hash === "en-cours" || hash === "rapport" || hash === "compte")) ? hash : "home");
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [driver]);

  function navigate(next: DriverSection) {
    const hash = next === "home" ? "" : `#${next}`;
    if (window.location.hash !== hash) window.history.pushState(null, "", hash || window.location.pathname + window.location.search);
    setSection(next);
    window.scrollTo({ top: 0 });
  }

  const selected = driver ? driverTab(section) : section;
  const nav = (close?: () => void) => <nav aria-label={driver ? "Navigation chauffeur" : "Menu passager"}>
    {items.map(({ id, label, Icon }) => <a key={id} href={`#${id === "home" ? "" : id}`} aria-current={selected === id ? "page" : undefined}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault(); navigate(id); close?.();
      }}><Icon size={18} />{label}</a>)}
  </nav>;

  return <div className={`tn-space${driver ? " tn-driver-space" : ""}`}>
    <aside className="panel tn-space-sidebar">{nav()}</aside>
    {driver ? <div className="tn-driver-bottom">{nav()}</div> : <>
    <div className="tn-space-mobile">
      <button type="button" className="button secondary" onClick={() => drawer.current?.showModal()} aria-haspopup="dialog"><Menu size={19} /> Menu</button>
      <span>{items.find((item) => item.id === section)?.label}</span>
    </div>
    <dialog ref={drawer} className="tn-space-drawer" aria-labelledby="tn-space-drawer-title">
      <div><h2 id="tn-space-drawer-title">Espace passager</h2>
        <button type="button" className="tn-icon-button" onClick={() => drawer.current?.close()} aria-label="Fermer le menu"><X /></button></div>
      {nav(() => drawer.current?.close())}
    </dialog></>}
    <div className="tn-space-content">
      {props.role === "DRIVER" ? props.children(section, navigate) : <>
        <div hidden={section !== "home"}>{props.children}</div>
        {section !== "home" && <AccountTripsPanel request={props.request} logo={props.logo} />}
      </>}
    </div>
  </div>;
}
