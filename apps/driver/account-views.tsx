import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { nativeRequest } from "../web/lib/tn/client";
import { accountHistoryPageSize, formatReportDay, formatTripClock, groupAccountTrips, reportPeriodLabels, reportPeriods, reportPeriodTitle, shiftPeriod, parisToday,
  type AccountHistory, type DriverReport, type ReportPeriod } from "../web/lib/tn/account-reports-model";
import { formatCommission, paymentNames, statusText, vehicleClassNames } from "../web/lib/tn/model";
import { formatEuro } from "../web/lib/tn/revenue-model";
import { api } from "./tracking";
import { Action, DriverLoader, DriverTabs, styles } from "./driver-ui";

export function DriverAccountView({ token, report = false }: { token: string; report?: boolean }) {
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
    setError(""); setData(undefined);
    void nativeRequest<AccountHistory | DriverReport>(api, `account-trips?${query}`, token, undefined, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Service indisponible.");
    });
    return () => controller.abort();
  }, [token, report, day, period, page, attempt]);

  const totals = data && "totals" in data ? data.totals : undefined;
  return <>
    {report && <>
      <Text accessibilityRole="header" style={styles.heading}>Recettes</Text>
      <DriverTabs items={reportPeriods.map((item) => [item, reportPeriodLabels[item]] as const)} label="Période des recettes" selected={period}
        onSelect={(item) => { setPeriod(item); setPage(1); }} />
      <View style={styles.card}>
        <Text accessibilityLiveRegion="polite" style={styles.label}>{reportPeriodTitle(day, period)}</Text>
        <View style={styles.row}>
          <Action label="Période précédente" alternate onPress={() => { setDay(shiftPeriod(day, period, -1)); setPage(1); }} />
          <Action label="Période suivante" alternate disabled={shiftPeriod(day, period, 1) > parisToday()}
            onPress={() => { setDay(shiftPeriod(day, period, 1)); setPage(1); }} />
        </View>
      </View>
    </>}
    {!!error && <View style={styles.card}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Action label="Réessayer" alternate onPress={() => setAttempt(attempt + 1)} /></View>}
    {!data && !error && <DriverLoader label={report ? "Chargement du rapport…" : "Chargement des courses…"} />}
    {totals && data && <>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>Net chauffeur</Text><Text style={[styles.heading, styles.light]}>{formatEuro(totals.netCents)}</Text>
        <View style={styles.between}><Text style={styles.lightMuted}>Brut TTC</Text><Text style={styles.light}>{formatEuro(totals.grossCents)}</Text></View>
        <View style={styles.between}><Text style={styles.lightMuted}>Commission Kours</Text><Text style={styles.light}>{formatEuro(totals.commissionCents)}</Text></View>
        <View style={styles.between}><Text style={styles.lightMuted}>Courses terminées</Text><Text style={styles.light}>{data.total}</Text></View>
      </View>
      {totals.withoutFare > 0 && <View style={styles.card}><Text style={styles.label}>
        {totals.withoutFare} course{totals.withoutFare === 1 ? "" : "s"} en attente de tarif final.
      </Text></View>}
    </>}
    {data && <>
      {!data.trips.length && <View style={styles.card}><Text style={styles.title}>{report ? "Aucune course terminée sur cette période" : "Votre historique est vide"}</Text></View>}
      {groupAccountTrips(data.trips, report).map(([date, trips]) => <View style={styles.archiveDay} key={date}>
        <Text accessibilityRole="header" style={styles.label}>{formatReportDay.format(new Date(`${date}T00:00:00Z`))}</Text>
        {trips.map((trip) => <View style={styles.card} key={trip.id}>
          <View style={styles.between}>
            <Text style={styles.line}>{formatTripClock.format(new Date(report ? trip.completedAt ?? trip.createdAt : trip.createdAt))}</Text>
            <View style={styles.pill}><Text style={styles.pillLabel}>{statusText[trip.status] ?? trip.status}</Text></View>
          </View>
          <Text style={styles.title}>{trip.pickup} → {trip.dropoff}</Text>
          <Text style={styles.line}>{vehicleClassNames[trip.vehicleClass]}{trip.method && ` · ${paymentNames[trip.method]}`}</Text>
          {trip.grossCents !== null ? <Text style={styles.label}>{formatEuro(trip.grossCents)}
            {report && trip.commissionCents != null ? ` · Commission ${trip.commissionBps == null ? "" : formatCommission(trip.commissionBps) + " · "}${formatEuro(trip.commissionCents)} · Net ${formatEuro(trip.grossCents - trip.commissionCents)}` : ""}</Text>
            : report && <Text style={styles.line}>Tarif à renseigner</Text>}
        </View>)}
      </View>)}
      {data.total > accountHistoryPageSize && <View style={styles.between}>
        <Action label="Précédent" alternate disabled={data.page <= 1} onPress={() => setPage(data.page - 1)} />
        <Text style={styles.line}>Page {data.page} sur {Math.ceil(data.total / accountHistoryPageSize)}</Text>
        <Action label="Suivant" alternate disabled={data.page * accountHistoryPageSize >= data.total} onPress={() => setPage(data.page + 1)} />
      </View>}
    </>}
  </>;
}
