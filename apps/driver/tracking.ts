import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { ApiError, nativeRequest } from "../web/lib/tn/client";
import { driverLocationTtlMs } from "../web/lib/tn/model";

export const api = process.env.EXPO_PUBLIC_KOURS_API_URL;
export const sessionKey = "kours.fr.driver.session";
const task = "kours-fr-driver-location";
const trackingOptions: Location.LocationOptions = { accuracy: Location.Accuracy.High, timeInterval: 6000, distanceInterval: 0 };

async function upload(token: string, { coords, timestamp }: Location.LocationObject) {
  const { latitude, longitude, accuracy } = coords;
  if (accuracy == null || accuracy > 250 || Date.now() - timestamp > driverLocationTtlMs) {
    throw new Error("Le GPS est imprécis. Activez la position précise ou placez-vous à ciel ouvert.");
  }
  await nativeRequest(api, "workspace", token, {
    action: "location", lat: latitude, lng: longitude, accuracy, capturedAt: Math.round(timestamp),
  });
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(task)) await Location.stopLocationUpdatesAsync(task);
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(task, async ({ data, error }) => {
  if (error || !data?.locations.length) return;
  const token = await SecureStore.getItemAsync(sessionKey);
  if (!token) { await stopTracking(); return; }
  try {
    await upload(token, data.locations.at(-1)!);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      if (error.status === 401) await SecureStore.deleteItemAsync(sessionKey);
      await stopTracking();
    }
  }
});

export async function permission() {
  if (!await Location.hasServicesEnabledAsync()) throw new Error("Activez la localisation du téléphone pour partager votre position.");
  if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error("Autorisez la localisation pour partager votre position.");
}

export async function allowBackgroundTracking() {
  if (!(await Location.requestBackgroundPermissionsAsync()).granted) {
    throw new Error("Dans les réglages du téléphone, choisissez « Toujours autoriser » pour la localisation de Kours Chauffeur.");
  }
  if (await Location.hasStartedLocationUpdatesAsync(task)) return;
  await Location.startLocationUpdatesAsync(task, {
    ...trackingOptions,
    timeInterval: 8000,
    distanceInterval: 0,
    deferredUpdatesInterval: 8000,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Kours Chauffeur",
      notificationBody: "Position partagée pendant votre disponibilité.",
      notificationColor: "#06694f",
      killServiceOnDestroy: true,
    },
  });
}

export function watchForeground(token: string, report: (message: string) => void) {
  let stopped = false;
  let inFlight = false;
  let locating = false;
  let lastSent = 0;
  let watch: Location.LocationSubscription | undefined;
  const publish = async (sample: Location.LocationObject) => {
    if (stopped || inFlight || Date.now() - lastSent < 6000) return;
    inFlight = true;
    try {
      await upload(token, sample);
      lastSent = Date.now();
      if (!stopped) report("");
    } catch (error) {
      if (!stopped) report(error instanceof Error ? error.message : "Impossible de transmettre votre position.");
    } finally { inFlight = false; }
  };
  const locate = () => {
    if (stopped || inFlight || locating || Date.now() - lastSent < 22000) return;
    locating = true;
    void (async () => {
      const known = await Location.getLastKnownPositionAsync({ maxAge: 15_000, requiredAccuracy: 250 });
      if (!stopped) await publish(known ?? await Location.getCurrentPositionAsync(trackingOptions));
    })().catch(() => { if (!stopped) report("Le GPS ne fournit pas encore de position récente."); }).finally(() => { locating = false; });
  };
  void (async () => {
    if (!await Location.hasServicesEnabledAsync() || !(await Location.getForegroundPermissionsAsync()).granted) {
      if (!stopped) report("Autorisez la position précise pour activer le partage.");
      return;
    }
    if (stopped) return;
    locate();
    watch = await Location.watchPositionAsync(trackingOptions, (sample) => void publish(sample),
      () => { if (!stopped) report("Impossible d’obtenir une position GPS. Vérifiez les réglages du téléphone."); });
    if (stopped) watch.remove();
  })().catch(() => { if (!stopped) report("Impossible d’activer le GPS. Vérifiez les réglages du téléphone."); });
  const timer = setInterval(locate, 15000);
  return () => { stopped = true; clearInterval(timer); watch?.remove(); };
}
