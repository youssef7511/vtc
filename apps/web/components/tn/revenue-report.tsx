"use client";

import { ArrowLeft, ArrowRight, Banknote, CirclePercent, Clock, RefreshCw, Route } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatCommission, paymentModes, paymentNames, vehicleClassNames, type PaymentMode } from "@/lib/tn/model";
import { formatEuro, maxFareCents, type RevenueReport } from "@/lib/tn/revenue-model";

type ReportTrip = RevenueReport["trips"][number];
const emptyFilters = { from: "", to: "", driverId: "" };
const endpoint = "/api/v1/revenue";
const parisDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
const showDate = (value: string) => parisDate.format(new Date(value));

function FareEditor({ trip, close, saved }: { trip: ReportTrip; close: () => void; saved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState(trip.amountCents == null ? "" : (trip.amountCents / 100).toFixed(2).replace(".", ","));
  const [method, setMethod] = useState<PaymentMode | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parts = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(amount.trim());
    const centimes = parts ? Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")) : NaN;
    if (!Number.isInteger(centimes) || centimes > maxFareCents) {
      setError("Saisissez un montant en euros avec au plus deux décimales.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "recordFare", tripId: trip.id, version: trip.version,
          amountCents: centimes, method: method || undefined,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || "Impossible d’enregistrer le montant.");
      }
      saved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Impossible d’enregistrer le montant.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="panel tn-fare-dialog" aria-labelledby="tn-fare-title"
    onCancel={(event) => { if (busy) event.preventDefault(); else close(); }}>
    <h2 id="tn-fare-title">{trip.amountCents === null ? "Saisir le montant" : "Corriger le montant"}</h2>
    <p className="form-help">{trip.pickup} → {trip.dropoff} · {trip.driverName}</p>
    {trip.amountHtCents !== null && trip.vatCents !== null && <p className="form-help">
      HT {formatEuro(trip.amountHtCents)} · TVA {formatEuro(trip.vatCents)} · TTC {formatEuro(trip.amountCents!)}
    </p>}
    <form onSubmit={save}>
      <label htmlFor="tn-fare-amount">Montant final en EUR</label>
      <input id="tn-fare-amount" value={amount} inputMode="decimal" autoFocus required maxLength={11} disabled={busy}
        onChange={(event) => setAmount(event.target.value)} />
      {!trip.method && <>
        <label htmlFor="tn-fare-method">Moyen de paiement</label>
        <select id="tn-fare-method" value={method} required disabled={busy}
          onChange={(event) => setMethod(event.target.value as PaymentMode | "")}>
          <option value="">Choisir un moyen de paiement</option>
          {paymentModes.map((mode) => <option key={mode} value={mode}>{paymentNames[mode]}</option>)}
        </select>
      </>}
      <p className="form-help">Taux Kours de la course · {formatCommission(trip.commissionBps)}</p>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="tn-fare-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={close}>Annuler</button>
        <button className="button primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </form>
  </dialog>;
}

export function RevenueReportPanel() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState({ ...emptyFilters, page: 1 });
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<ReportTrip | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    for (const [field, value] of Object.entries(filters)) {
      if (value) query.set(field, String(value));
    }
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const response = await fetch(`${endpoint}?${query}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) setReport(body);
        else throw new Error(body.error || "Le rapport est indisponible.");
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Le rapport est indisponible.");
          setReport(null);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [filters, reload]);

  function filterDriver(driverId: string) {
    setDraft({ from: filters.from, to: filters.to, driverId });
    setFilters({ ...filters, driverId, page: 1 });
  }

  const totalPages = report ? Math.max(1, Math.ceil(report.totals.trips / report.pageSize)) : 1;
  const stats = report ? [
    { label: "Courses terminées", value: report.totals.trips, Icon: Route },
    { label: "Total des courses", value: formatEuro(report.totals.grossCents), Icon: Banknote },
    { label: "Commission Kours", value: formatEuro(report.totals.commissionCents), Icon: CirclePercent },
    { label: "Montants à saisir", value: report.totals.withoutFare, Icon: Clock },
  ] : [];

  return <div className="tn-report">
    <div className="section-heading tn-report-heading">
      <div><h1>Rapport CA</h1><p>Montants et commissions des courses terminées, par chauffeur.</p></div>
      <button type="button" className="button secondary" disabled={loading} onClick={() => setReload((count) => count + 1)}>
        <RefreshCw size={17} /> Actualiser
      </button>
    </div>
    <form className="panel tn-report-filters" onSubmit={(event) => {
      event.preventDefault();
      setNotice("");
      setFilters({ ...draft, page: 1 });
    }}>
      <label>Chauffeur
        <select value={draft.driverId} onChange={(event) => setDraft({ ...draft, driverId: event.target.value })}>
          <option value="">Tous les chauffeurs</option>
          {report?.drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}{driver.plate ? ` · ${driver.plate}` : ""}</option>)}
        </select>
      </label>
      <label>Du<input type="date" value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
      <label>Au<input type="date" value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <button type="submit" className="button primary">Filtrer</button>
      {(draft.from || draft.to || draft.driverId || filters.from || filters.to || filters.driverId) &&
        <button type="button" className="button secondary" onClick={() => { setDraft(emptyFilters); setFilters({ ...emptyFilters, page: 1 }); }}>Réinitialiser</button>}
    </form>
    {notice && <p className="tn-report-feedback" role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {loading && <p className="form-help" role="status">Chargement du rapport…</p>}
    {report && <>
      <div className="tn-report-stats">
        {stats.map(({ label, value, Icon }) => <div className="panel stat" key={label}>
          <span className="cabin-icon"><Icon size={20} /></span><div><span>{label}</span><strong>{value}</strong></div>
        </div>)}
      </div>
      <p className="form-help tn-report-note">Les totaux portent sur les montants saisis. La commission est arrondie au centime.</p>
      <section className="panel tn-report-panel" aria-labelledby="tn-driver-totals">
        <h2 id="tn-driver-totals">Totaux par chauffeur</h2>
        {!report.byDriver.length ? <p className="form-help">Aucune course terminée pour ces filtres.</p> :
          <div className="tn-report-table" role="region" aria-labelledby="tn-driver-totals" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Chauffeur</th><th scope="col">Courses</th><th scope="col">À saisir</th>
                <th scope="col">Total courses</th><th scope="col">Commission Kours</th><th scope="col">Part chauffeur</th></tr></thead>
              <tbody>{report.byDriver.map((driver) => <tr key={driver.id}>
                <th scope="row"><button className="tn-report-link" type="button" onClick={() => filterDriver(driver.id)}>{driver.name}</button>
                  {driver.plate && <small>{driver.plate}</small>}</th>
                <td>{driver.trips}</td><td>{driver.withoutFare}</td>
                <td>{formatEuro(driver.grossCents)}</td><td>{formatEuro(driver.commissionCents)}</td>
                <td>{formatEuro(driver.grossCents - driver.commissionCents)}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      </section>
      <section className="panel tn-report-panel" aria-labelledby="tn-report-history">
        <h2 id="tn-report-history">Historique des courses</h2>
        {!report.trips.length ? <p className="form-help">L’historique se remplit à la fin des courses.</p> :
          <div className="tn-report-table" role="region" aria-labelledby="tn-report-history" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Date et trajet</th><th scope="col">Chauffeur</th><th scope="col">Paiement prévu</th>
                <th scope="col">Montant</th><th scope="col">Taux</th><th scope="col">Commission</th><th scope="col">Saisie</th></tr></thead>
              <tbody>{report.trips.map((trip) => <tr key={trip.id}>
                <th scope="row"><time dateTime={trip.completedAt}>{showDate(trip.completedAt)}</time><small>{trip.pickup} → {trip.dropoff}</small></th>
                <td>{trip.driverName}<small>{vehicleClassNames[trip.vehicleClass]}</small></td>
                <td>{trip.method ? paymentNames[trip.method] : "—"}</td>
                <td>{trip.amountCents === null ? <span className="status status--amber">À saisir</span> : formatEuro(trip.amountCents)}</td>
                <td>{formatCommission(trip.commissionBps)}</td>
                <td>{trip.commissionCents === null ? "—" : formatEuro(trip.commissionCents)}</td>
                <td>
                  {trip.editable && <button type="button" className="button secondary tn-report-edit" disabled={loading}
                    aria-label={`${trip.amountCents === null ? "Saisir" : "Corriger"} le montant · ${trip.pickup} → ${trip.dropoff}`}
                    onClick={() => { setNotice(""); setEditing(trip); }}>{trip.amountCents === null ? "Saisir" : "Corriger"}</button>}
                  {trip.revisions.length > 0 && <details className="tn-fare-revisions">
                    <summary>Journal</summary>
                    <ol>{trip.revisions.map((entry) => <li key={entry.id}>
                      <time dateTime={entry.at}>{showDate(entry.at)}</time>{entry.by && <> · {entry.by}</>}
                      <small>{entry.previousAmountCents !== null && <>{formatEuro(entry.previousAmountCents)} → </>}
                        {formatEuro(entry.amountCents)} · Commission {formatEuro(entry.commissionCents)}</small>
                    </li>)}</ol>
                  </details>}
                </td>
              </tr>)}</tbody>
            </table>
          </div>}
        {totalPages > 1 && <div className="tn-report-pages">
          <button type="button" className="button secondary" aria-label="Page précédente" disabled={loading || report.page <= 1}
            onClick={() => setFilters({ ...filters, page: report.page - 1 })}><ArrowLeft size={17} /></button>
          <span>Page {report.page} sur {totalPages}</span>
          <button type="button" className="button secondary" aria-label="Page suivante" disabled={loading || report.page >= totalPages}
            onClick={() => setFilters({ ...filters, page: report.page + 1 })}><ArrowRight size={17} /></button>
        </div>}
      </section>
    </>}
    {editing && <FareEditor trip={editing} close={() => setEditing(null)} saved={() => {
      setEditing(null);
      setNotice("Montant et commission enregistrés.");
      setReload((count) => count + 1);
    }} />}
  </div>;
}
