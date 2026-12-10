"use client";

import { useEffect, useState, type FormEvent } from "react";
import { KoursLoading } from "./kours-loading";

type Operator = {
  id: string; name: string; siren: string; revtcRef: string; contact: string;
  enabled: boolean; vatRegime: string; monthlyTurnoverBps: number | null; perRideBps: number | null;
  territories: { code: string }[];
};
type Directory = {
  operators: Operator[];
  drivers: { id: string; name: string; plate: string | null; operatorId: string | null }[];
  departments: { code: string; name: string }[];
};
const path = "/api/v1/operators";

export function FranchisePanel() {
  const [directory, setDirectory] = useState<Directory>();
  const [selected, setSelected] = useState("");
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const operator = directory?.operators.find(({ id }) => id === selected);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setDirectory(body);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Chargement indisponible.");
    });
    return () => controller.abort();
  }, [revision]);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json()).error);
      setMessage("Modification enregistrée.");
      refresh((value) => value + 1);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Enregistrement indisponible.");
      return false;
    } finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rate = (name: string) => form.get(name) === "" ? null : Math.round(Number(form.get(name)) * 100);
    void send({ action: "save", id: operator?.id, name: form.get("name"), siren: form.get("siren"), revtcRef: form.get("revtcRef"),
      contact: form.get("contact"), vatRegime: form.get("vatRegime"), enabled: form.has("enabled"),
      monthlyTurnoverBps: rate("monthly"), perRideBps: rate("perRide"), departments: form.getAll("department") });
  }

  return <div className="tn-stack">
    <div className="section-heading"><div><h1>Franchises</h1><p>Exploitants et territoires en Île-de-France</p></div></div>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!directory && !error && <KoursLoading />}
    {directory && <>
      <section className="panel passenger-card">
        <form onSubmit={save} key={selected + ":" + revision}>
          <label>Exploitant<select value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Nouvel exploitant</option>
            {directory.operators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Raison sociale<input name="name" required maxLength={120} defaultValue={operator?.name} /></label>
          <label>SIREN<input name="siren" required pattern="[0-9]{9}" inputMode="numeric" defaultValue={operator?.siren} /></label>
          <label>Référence REVTC<input name="revtcRef" required defaultValue={operator?.revtcRef} /></label>
          <label>Coordonnées de l’exploitant<input name="contact" required defaultValue={operator?.contact} /></label>
          <label>Régime TVA<select name="vatRegime" defaultValue={operator?.vatRegime ?? "FRANCHISE_BASE"}>
            <option value="FRANCHISE_BASE">Franchise en base</option><option value="ASSUJETTI_10">Transport assujetti à 10 %</option>
          </select></label>
          <label>Pourcentage mensuel du chiffre d’affaires<input name="monthly" type="number" min="0" max="100" step=".01"
            defaultValue={operator?.monthlyTurnoverBps == null ? "" : operator.monthlyTurnoverBps / 100} /></label>
          <label>Pourcentage par course<input name="perRide" type="number" min="0" max="100" step=".01"
            defaultValue={operator?.perRideBps == null ? "" : operator.perRideBps / 100} /></label>
          <label><input type="checkbox" name="enabled" defaultChecked={operator?.enabled ?? true} /> Exploitant actif</label>
          <fieldset className="tn-vehicles"><legend>Départements de prise en charge</legend><div className="tn-payment-options">
            {directory.departments.map(({ code, name }) => {
              const owner = directory.operators.find((item) => item.territories.some((territory) => territory.code === code));
              return <label key={code}><input name="department" type="checkbox" value={code}
                defaultChecked={owner?.id === operator?.id && !!owner} disabled={!!owner && owner.id !== operator?.id} />
                {code} · {name}</label>;
            })}
          </div></fieldset>
          <button className="button primary" disabled={busy}>Enregistrer l’exploitant</button>
        </form>
      </section>
      {operator && <section className="panel passenger-card">
        <h2>Accès et chauffeurs</h2>
        <form onSubmit={async (event) => {
          event.preventDefault();
          const formElement = event.currentTarget;
          if (await send({ ...Object.fromEntries(new FormData(formElement)), operatorId: operator.id, action: "createLogin" })) formElement.reset();
        }}>
          <label>Nom<input name="name" required /></label>
          <label>E-mail de l’exploitant<input name="email" type="email" required /></label>
          <label>Mot de passe initial<input name="password" type="password" minLength={12} required /></label>
          <button className="button secondary" disabled={busy}>Créer un accès</button>
        </form>
        <form onSubmit={(event) => {
          event.preventDefault();
          void send({ action: "assignDriver", operatorId: operator.id, driverId: new FormData(event.currentTarget).get("driverId") });
        }}>
          <label>Chauffeur<select name="driverId" required defaultValue="">
            <option value="" disabled>Sélectionner</option>
            {directory.drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name} · {driver.plate ?? "Sans plaque"}
              {driver.operatorId ? " · " + directory.operators.find((item) => item.id === driver.operatorId)?.name : ""}</option>)}
          </select></label>
          <button className="button secondary" disabled={busy}>Rattacher le chauffeur</button>
        </form>
      </section>}
    </>}
  </div>;
}
