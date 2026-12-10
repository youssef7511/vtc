import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { requireOptionalNativeModule } from "expo";
import * as SecureStore from "expo-secure-store";
import * as SplashScreen from "expo-splash-screen";
import { ApiError, nativeRequest } from "../web/lib/tn/client";
import { driverCourseViews, driverSections, driverTab, type DriverSection } from "../web/lib/tn/driver-navigation";
import { assigned, formatCommission, hasFreshLocation, paymentModes, paymentNames, statusText, vehicleClassNames, type LiveTrip, type Workspace } from "../web/lib/tn/model";
import { DriverAccountView } from "./account-views";
import { Action, BrandMark, colors, DriverLoader, DriverTabs, styles } from "./driver-ui";
import { DriverRoutePreview } from "./route-preview";
import { allowBackgroundTracking, api, permission, sessionKey, stopTracking, watchForeground } from "./tracking";

void SplashScreen.preventAutoHideAsync().catch(() => {});

const describeError = (error: unknown) => error instanceof Error ? error.message : "Service indisponible.";

function RouteCard({ trip, offer = false }: { trip: LiveTrip; offer?: boolean }) {
  return <>
    <View style={styles.pill}><Text style={styles.pillLabel}>{offer ? "Nouvelle demande" : statusText[trip.status] ?? trip.status}</Text></View>
    <View style={native.stop}><Text style={native.stopMarker}>A</Text><Text style={[styles.label, native.stopName]}>{trip.pickup.name}</Text></View>
    <View style={native.stop}><Text style={[native.stopMarker, native.stopDestination]}>B</Text><Text style={[styles.label, native.stopName]}>{trip.dropoff.name}</Text></View>
    <Text style={styles.line}>{vehicleClassNames[trip.vehicleClass]}
      {trip.payment && ` · ${paymentNames[trip.payment.method]}`}
      {trip.payment?.commissionBps != null && ` · Commission Kours ${formatCommission(trip.payment.commissionBps)}`}</Text>
  </>;
}

function DriverSpace() {
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<Workspace | null>(null);
  const [initial, setInitial] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, showPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [background, setBackground] = useState(false);
  const [shareLocation, setShareLocation] = useState(false);
  const [showProof, setShowProof] = useState(false);
  const [section, setSection] = useState<DriverSection>("home");
  const [previewOffer, setPreviewOffer] = useState("");
  const writing = useRef(false);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const account = data?.account;
  const online = !!(account?.approved && account.online && !account.suspendedUntil);
  const available = online && !!account?.acceptedPayments.length;
  const locationEnabled = data?.driverLocationEnabled === true;
  const sharing = locationEnabled && online && shareLocation;
  const availability = !account?.approved ? "Dossier en attente" : account.suspendedUntil ? "Disponibilité suspendue"
    : !online ? "Vous êtes hors ligne" : available ? "Prêt à recevoir des courses" : "Disponibilité en attente";

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(sessionKey).then((restored) => {
      if (!active) return;
      setToken(restored);
      if (!restored) setInitial(false);
    }).catch(() => { if (active) setInitial(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token) return;
    let closed = false;
    let reading = false;
    const sync = async () => {
      if (writing.current || reading || AppState.currentState === "background") return;
      reading = true;
      try {
        const next = await nativeRequest<Workspace>(api, "workspace?role=DRIVER", token);
        if (!closed && !writing.current) setData(next);
      } catch (failure) {
        if (!closed && failure instanceof ApiError && failure.status === 401) {
          await Promise.allSettled([stopTracking(), SecureStore.deleteItemAsync(sessionKey)]);
          setData(null); setToken(null);
        } else if (!closed) {
          setError(describeError(failure));
        }
      } finally {
        reading = false;
        if (!closed) setInitial(false);
      }
    };
    const activity = () => { void nativeRequest(api, "workspace?role=DRIVER", token, { action: "activity" }).catch(() => {}); };
    void sync();
    activity();
    const timer = setInterval(() => { void sync(); }, 4000);
    const foreground = AppState.addEventListener("change", (status) => { if (status === "active") { activity(); void sync(); } });
    return () => { closed = true; clearInterval(timer); foreground.remove(); };
  }, [token]);

  useEffect(() => {
    if (!token || !sharing) {
      void stopTracking().catch(() => {});
      if (!locationEnabled || !online) { setShareLocation(false); setBackground(false); }
      return;
    }
    let stopWatch: (() => void) | undefined;
    const resume = () => {
      stopWatch?.();
      stopWatch = watchForeground(token, setGpsError);
    };
    if (AppState.currentState !== "background") resume();
    const change = AppState.addEventListener("change", (status) => {
      if (status === "active") resume();
      else { stopWatch?.(); stopWatch = undefined; }
    });
    return () => { change.remove(); stopWatch?.(); };
  }, [locationEnabled, online, sharing, token]);

  async function run(effect: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true); setError("");
    try { await effect(); }
    catch (failure) { setError(describeError(failure)); }
    finally { writing.current = false; setBusy(false); }
  }

  async function command(body: Record<string, unknown>) {
    const next = await nativeRequest<Workspace>(api, "workspace?role=DRIVER", token, body);
    setData(next);
  }

  function signIn() {
    if (!email.trim() || password.length < 12) return;
    void run(async () => {
      const login = await nativeRequest<{ token: string; account: { role: string } }>(
        api, "session", null, { action: "login", client: "native", role: "DRIVER", email: email.trim(), password },
      );
      if (login.account.role !== "DRIVER") throw new Error("Connectez-vous avec un compte chauffeur.");
      const next = await nativeRequest<Workspace>(api, "workspace?role=DRIVER", login.token);
      await SecureStore.setItemAsync(sessionKey, login.token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
      setSection("home"); setToken(login.token); setData(next); setPassword("");
    });
  }

  function logOut() {
    void run(async () => {
      if (account?.online) await command({ action: "online", online: false });
      await stopTracking().catch(() => {});
      await nativeRequest(api, "session", token, { action: "logout" });
      await SecureStore.deleteItemAsync(sessionKey);
      setToken(null); setData(null); setBackground(false);
    });
  }

  const current = data?.trips.find((trip) => assigned(trip.status));
  const controls = {
    ACCEPTED: ["depart", "En route"],
    DRIVER_EN_ROUTE: ["arrive", "Je suis arrivé"],
    IN_PROGRESS: ["complete", "Terminer la course"],
  } as const;
  const next = current ? controls[current.status as keyof typeof controls] : undefined;
  const visibleOffer = data?.offers.find((trip) => trip.id === previewOffer) ?? data?.offers[0];

  if (initial || (busy && !data)) return <DriverLoader label={busy ? "Connexion à Kours…" : "Ouverture de Kours Chauffeur…"} />;

  if (!data || !account) return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.background}>
    <ScrollView contentContainerStyle={[styles.page, native.loginPage]} keyboardShouldPersistTaps="handled">
      <View style={[styles.hero, native.loginHero]}>
        <BrandMark size={55} /><Text style={styles.eyebrow}>Île-de-France</Text>
        <Text accessibilityRole="header" style={[styles.heading, styles.light]}>Kours Chauffeur</Text>
        <Text style={styles.lightMuted}>Passez en ligne et gérez vos courses au même endroit.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.title}>Connexion chauffeur</Text>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Text style={styles.label}>Adresse e-mail</Text>
        <TextInput accessibilityLabel="Adresse e-mail" placeholder="vous@exemple.tn" placeholderTextColor={colors.muted}
          autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="next"
          onSubmitEditing={() => passwordField.current?.focus()} style={styles.input} value={email} onChangeText={setEmail} />
        <View style={styles.between}>
          <Text style={styles.label}>Mot de passe</Text>
          <Pressable accessibilityRole="button" onPress={() => showPassword(!passwordVisible)} hitSlop={8}>
            <Text style={native.textAction}>{passwordVisible ? "Masquer" : "Afficher"}</Text>
          </Pressable>
        </View>
        <TextInput ref={passwordField} accessibilityLabel="Mot de passe" placeholder="Votre mot de passe" placeholderTextColor={colors.muted}
          secureTextEntry={!passwordVisible} autoCapitalize="none" autoComplete="current-password" returnKeyType="go"
          onSubmitEditing={signIn} style={styles.input} value={password} onChangeText={setPassword} />
        <Action label="Se connecter" disabled={!email.trim() || password.length < 12} onPress={signIn} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;

  return <>
    <View style={styles.header}>
      <View style={styles.brandRow}><BrandMark /><Text style={styles.brand}>Kours Chauffeur</Text></View>
      <View style={styles.pill}><Text style={styles.pillLabel}>{online ? "En ligne" : "Hors ligne"}</Text></View>
    </View>
    <ScrollView key={section} style={styles.background} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {section === "rapport" && token && <DriverAccountView token={token} report />}
      {section === "home" && <>
        <View style={styles.hero}>
          <View style={styles.between}>
            <Text style={styles.eyebrow}>{vehicleClassNames[account.vehicleClass]} · Île-de-France</Text>
            <Switch accessibilityLabel="Disponibilité chauffeur" value={online} disabled={busy || !account.approved || !!account.suspendedUntil || !!current}
              trackColor={{ true: "#49b88d", false: "#718780" }} onValueChange={(value) => void run(() => command({ action: "online", online: value }))} />
          </View>
          <Text accessibilityRole="header" style={[styles.heading, styles.light]}>{account.name}</Text>
          <Text style={[styles.title, styles.light]}>{availability}</Text>
          <View style={styles.row}>
            <View style={styles.pill}><Text style={styles.pillLabel}>{account.acceptedPayments.length} paiement{account.acceptedPayments.length === 1 ? "" : "s"}</Text></View>
          </View>
        </View>
        {account.suspendedUntil && <Text style={styles.line}>Disponibilité suspendue jusqu’au {new Date(account.suspendedUntil).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}.</Text>}
        <View style={styles.card}>
          <Text style={styles.title}>{current ? "Course en cours" : "Demandes de course"}</Text>
          {current ? <RouteCard trip={current} /> : <Text accessibilityLiveRegion="polite" style={styles.line}>{data.offers.length
            ? `${data.offers.length} demande${data.offers.length === 1 ? "" : "s"} disponible${data.offers.length === 1 ? "" : "s"}`
            : "Aucune demande disponible."}</Text>}
          <Action label={current ? "Ouvrir la course" : "Voir les demandes"} alternate onPress={() => setSection(current ? "en-cours" : "courses")} />
        </View>
      </>}
      {(section === "courses" || section === "en-cours" || section === "historique") && <>
        <Text accessibilityRole="header" style={styles.heading}>Courses</Text>
        <DriverTabs items={driverCourseViews} label="Vues des courses" selected={section} onSelect={setSection} />
        {section === "historique" && token && <DriverAccountView token={token} />}
        {section === "en-cours" && (current ? <View style={styles.card}><RouteCard trip={current} />
          {token && <DriverRoutePreview key={current.id} trip={current} token={token} />}
          <Text style={styles.line}>Passager · {current.rider}</Text>
          {current.bookingProof && <>
            <Action label={showProof ? "Masquer le justificatif" : "Justificatif de réservation préalable"} alternate onPress={() => setShowProof(!showProof)} />
            {showProof && <View style={styles.card}>
              <Text style={styles.label}>{current.bookingProof.operatorName}</Text>
              <Text style={styles.line}>SIREN {current.bookingProof.siren} · REVTC {current.bookingProof.revtcRef}</Text>
              <Text style={styles.line}>{current.bookingProof.contact}</Text>
              <Text style={styles.line}>{current.bookingProof.passengerName} · {current.bookingProof.passengerPhone}</Text>
              <Text style={styles.line}>Réservé le {new Date(current.bookingProof.bookedAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</Text>
              <Text style={styles.line}>Prise en charge le {new Date(current.bookingProof.pickupAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · {current.bookingProof.pickup}</Text>
            </View>}
          </>}
          <Action label="Ouvrir le point de départ" alternate onPress={() => void run(async () => {
            await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${current.pickup.lat}%2C${current.pickup.lng}`);
          })} />
          {next && <Action label={next[1]} disabled={busy} onPress={() => void run(async () => {
            await command({ action: next[0], tripId: current.id });
            if (next[0] === "complete") setSection("historique");
          })} />}
          {current.status === "DRIVER_ARRIVED" && <>
            <TextInput accessibilityLabel="Code passager" placeholder="Code passager" placeholderTextColor={colors.muted}
              keyboardType="number-pad" maxLength={4} value={pin} onChangeText={(value) => setPin(value.replace(/\D/g, ""))} style={styles.input} />
            <Action label="Démarrer la course" disabled={busy || pin.length !== 4} onPress={() => void run(async () => {
              await command({ action: "start", tripId: current.id, pin }); setPin("");
            })} />
          </>}
        </View> : <View style={styles.card}>
          <Text style={styles.title}>Aucune course en cours</Text>
          <Action label="Voir les demandes" alternate onPress={() => setSection("courses")} />
        </View>)}
        {section === "courses" && <>
          {!data.offers.length && <View style={styles.card}>
            <Text style={styles.title}>Aucune demande disponible</Text>
            <Text style={styles.line}>{current ? "Terminez votre course en cours pour recevoir de nouvelles demandes." : available
              ? "Les nouvelles demandes compatibles s’afficheront ici."
              : "Passez en ligne et choisissez au moins un moyen de paiement."}</Text>
          </View>}
          {data.offers.map((trip) => <View key={trip.id} style={styles.card}><RouteCard trip={trip} offer />
            {token && (visibleOffer?.id === trip.id ? <DriverRoutePreview trip={trip} token={token} /> :
              <Action label="Voir l’itinéraire" alternate onPress={() => setPreviewOffer(trip.id)} />)}
            <View style={styles.row}>
              <Action label="Accepter" disabled={busy} onPress={() => void run(async () => {
                await command({ action: "accept", tripId: trip.id }); setSection("en-cours");
              })} />
              <Action label="Refuser" disabled={busy} alternate onPress={() => void run(() => command({ action: "decline", tripId: trip.id }))} />
            </View>
          </View>)}
        </>}
      </>}
      {section === "compte" && <>
        <Text accessibilityRole="header" style={styles.heading}>Compte</Text>
        <Text style={styles.line}>{account.name} · {vehicleClassNames[account.vehicleClass]}</Text>
        <View style={styles.card}>
          <Text style={styles.title}>Paiements acceptés</Text>
          <View style={styles.row}>{paymentModes.map((mode) => {
            const checked = account.acceptedPayments.includes(mode);
            return <Pressable key={mode} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: busy }}
              style={[native.payment, checked && styles.alternate]} disabled={busy} onPress={() => void run(async () => {
                const methods = account.acceptedPayments.filter((item) => item !== mode);
                if (!checked) methods.push(mode);
                await command({ action: "paymentPreferences", methods });
              })}><Text style={checked ? native.textAction : styles.label}>{checked ? "✓  " : ""}{paymentNames[mode]}</Text></Pressable>;
          })}</View>
          {account.inactivityPolicy && <Text style={styles.line}>Après 7 jours sans utilisation, la disponibilité est suspendue pendant 2 mois.</Text>}
        </View>
        {locationEnabled && online && <View style={styles.card}>
          <Text style={styles.title}>Partage de position</Text>
          <Text accessibilityLiveRegion="polite" style={styles.line}>{sharing
            ? gpsError || (hasFreshLocation(account.locationAt) ? "Position partagée." : "Recherche de votre position…")
            : "Partage facultatif pendant votre course."}</Text>
          <Action label={sharing ? "Arrêter le partage" : "Partager ma position"} alternate disabled={busy} onPress={() => void run(async () => {
            setGpsError("");
            if (sharing) {
              await stopTracking();
              setShareLocation(false);
              setBackground(false);
              await command({ action: "clearLocation" });
            } else {
              await permission();
              setShareLocation(true);
            }
          })} />
          {sharing && !background && <Action label="Autoriser en arrière-plan" alternate disabled={busy} onPress={() => void run(async () => {
            await allowBackgroundTracking(); setBackground(true);
          })} />}
        </View>}
        <Action label="Se déconnecter" alternate disabled={busy || !!current} onPress={logOut} />
      </>}
    </ScrollView>
    <DriverTabs items={driverSections} label="Navigation chauffeur" selected={driverTab(section)}
      onSelect={(tab) => setSection(tab === "courses" && current ? "en-cours" : tab)} bottom />
  </>;
}

export default function App() {
  useEffect(() => {
    if (__DEV__) {
      const menu = requireOptionalNativeModule<{ setToolsButtonVisible(visible: boolean): Promise<void> }>("ExpoDevMenu");
      void menu?.setToolsButtonVisible(false).catch(() => {});
    }
  }, []);
  return <SafeAreaProvider><SafeAreaView style={styles.background} onLayout={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
    <StatusBar barStyle="dark-content" /><DriverSpace />
  </SafeAreaView></SafeAreaProvider>;
}

const native = StyleSheet.create({
  loginPage: { flexGrow: 1, justifyContent: "center", paddingVertical: 18 },
  loginHero: { paddingVertical: 23 },
  textAction: { color: colors.green, fontSize: 14, fontWeight: "700" },
  payment: { minHeight: 44, borderRadius: 10, borderColor: colors.border, borderWidth: 1, justifyContent: "center", paddingHorizontal: 11 },
  stop: { flexDirection: "row", alignItems: "center", gap: 8 },
  stopMarker: { borderRadius: 14, width: 27, height: 27, textAlign: "center", lineHeight: 27, color: colors.paper, backgroundColor: colors.green, fontWeight: "700" },
  stopDestination: { backgroundColor: colors.forest },
  stopName: { flex: 1 },
});
