"use client";

import { ArrowLeft, ArrowRight, CalendarDays, ReceiptText, Route } from "lucide-react";
import { useEffect, useState } from "react";
import { accountHistoryPageSize, formatReportDay, formatTripClock, groupAccountTrips, reportPeriodLabels, reportPeriods, reportPeriodTitle, shiftPeriod, parisToday,
  type AccountHistory, type DriverReport, type ReportPeriod } from "@/lib/tn/account-reports-model";
import { formatCommission, paymentNames, statusText, vehicleClassNames } from "@/lib/tn/model";
import { formatEuro } from "@/lib/tn/revenue-model";
import { KoursLoading } from "./kours-loading";

export type AccountTripsRequest = (query: string, signal: AbortSignal) => Promise<AccountHistory | DriverReport>;

export async function requestAccountTrips(query: string, signal: AbortSignal) {
  const response = await fetch(`/api/v1/account-trips?${query}`, { signal, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Service indisponible.");
  return body as AccountHistory | DriverReport;
}

export function AccountTripsPanel({ report = false, embedded = false, request = requestAccountTrips, logo }: {
  report?: boolean; embedded?: boolean; request?: AccountTripsRequest; logo?: string;
}) {
  const [day, setDay] = useState(parisToday);
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AccountHistory | DriverReport>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (report) { query.set("view", "report"); query.set("day", day); query.set("period", period); }
    setData(undefined); setError("");
    void request(query.toString(), controller.signal).then((response) => {
      if (!controller.signal.aborted) setData(response);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Service indisponible.");
    });
    return () => controller.abort();
  }, [day, page, period, report, request, attempt]);

  const totals = data && "totals" in data ? data.totals : undefined;
  const changeDay = (date: string) => { setDay(date); setPage(1); };

  return <div className="tn-account-trips">
    {!embedded && <div className="section-heading"><div><h1>{report ? "Recettes" : "Historique des courses"}</h1></div></div>}
    {report && <section className="panel tn-report-period">
      <div className="tn-segments" role="group" aria-label="Période des recettes">
        {reportPeriods.map((item) => <button key={item} type="button" aria-pressed={period === item}
          onClick={() => { setPeriod(item); setPage(1); }}>{reportPeriodLabels[item]}</button>)}
      </div>
      <div className="tn-period-dates">
        <button type="button" className="tn-icon-button" aria-label="Période précédente" onClick={() => changeDay(shiftPeriod(day, period, -1))}><ArrowLeft size={17} /></button>
        <strong aria-live="polite">{reportPeriodTitle(day, period)}</strong>
        <button type="button" className="tn-icon-button" aria-label="Période suivante" disabled={shiftPeriod(day, period, 1) > parisToday()}
          onClick={() => changeDay(shiftPeriod(day, period, 1))}><ArrowRight size={17} /></button>
      </div>
      <div className="tn-day-control"><CalendarDays size={17} /><label>Choisir une date <input type="date" value={day} max={parisToday()}
        onChange={(event) => { if (event.currentTarget.value && event.currentTarget.validity.valid) changeDay(event.currentTarget.value); }} /></label></div>
    </section>}
    {error && <div className="error-banner" role="alert">{error}
      <button type="button" className="button secondary" onClick={() => setAttempt(attempt + 1)}>Réessayer</button></div>}
    {!data && !error && <KoursLoading logo={logo} />}
    {totals && data && <>
      <section className="tn-earnings-summary" aria-label="Totaux de la période">
        <div><span>Net chauffeur</span><strong>{formatEuro(totals.netCents)}</strong></div>
        <dl><div><dt>Brut TTC</dt><dd>{formatEuro(totals.grossCents)}</dd></div>
          <div><dt>Commission Kours</dt><dd>{formatEuro(totals.commissionCents)}</dd></div>
          <div><dt>Courses terminées</dt><dd>{data.total}</dd></div></dl>
      </section>
      {totals.withoutFare > 0 && <div className="panel tn-pending-fares"><ReceiptText size={18} />
        <p>{totals.withoutFare} course{totals.withoutFare > 1 ? "s" : ""} en attente de tarif final.</p></div>}
    </>}
    {data && <section className="panel tn-trip-archive">
      <h2>{report ? "Détail des courses" : "Vos courses"}</h2>
      {!data.trips.length && <div className="tn-empty-section"><Route size={25} /><p>{report ? "Aucune course terminée sur cette période." : "Votre historique est vide."}</p></div>}
      {groupAccountTrips(data.trips, report).map(([date, trips]) => <section className="tn-archive-day" key={date}>
        <h3>{formatReportDay.format(new Date(`${date}T00:00:00Z`))}</h3>
        {trips.map((trip) => {
          const at = report ? trip.completedAt ?? trip.createdAt : trip.createdAt;
          return <article key={trip.id} className="tn-archive-entry">
            <div className="tn-archive-time"><time dateTime={at}>{formatTripClock.format(new Date(at))}</time>
              <span className={`status status--${trip.status === "COMPLETED" ? "green" : "slate"}`}>{statusText[trip.status] ?? trip.status}</span></div>
            <strong>{trip.pickup} → {trip.dropoff}</strong>
            <p className="form-help">{vehicleClassNames[trip.vehicleClass]}{trip.method && ` · ${paymentNames[trip.method]}`}</p>
            {trip.grossCents !== null && <p className="tn-archive-fare"><ReceiptText size={15} />{formatEuro(trip.grossCents)}
              {report && trip.commissionCents != null && <> · Commission {trip.commissionBps == null ? "" : `${formatCommission(trip.commissionBps)} · `}
                {formatEuro(trip.commissionCents)} · Net {formatEuro(trip.grossCents - trip.commissionCents)}</>}</p>}
            {report && trip.grossCents === null && <p className="form-help">Tarif à renseigner</p>}
          </article>;
        })}
      </section>)}
      {data.total > accountHistoryPageSize && <div className="tn-report-pages">
        <button type="button" className="button secondary" disabled={data.page <= 1} aria-label="Page précédente" onClick={() => setPage(data.page - 1)}><ArrowLeft size={17} /></button>
        <span>Page {data.page} sur {Math.ceil(data.total / accountHistoryPageSize)}</span>
        <button type="button" className="button secondary" disabled={data.page * accountHistoryPageSize >= data.total}
          aria-label="Page suivante" onClick={() => setPage(data.page + 1)}><ArrowRight size={17} /></button>
      </div>}
    </section>}
  </div>;
}
