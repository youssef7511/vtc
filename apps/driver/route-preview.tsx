import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import { DomWebView } from "@expo/dom-webview";
import { useRoadRoute } from "../web/components/tn/use-road-route";
import { nativeRequest } from "../web/lib/tn/client";
import { formatRouteEstimate, type RequestRoadRoute, type RoadRoute } from "../web/lib/tn/maps";
import type { LiveTrip, Point } from "../web/lib/tn/model";
import { colors, styles } from "./driver-ui";
import { api } from "./tracking";

const coordinates = ({ lat, lng }: Point) => ({ lat, lng });
const previewUrl = api?.trim() ? `${api.trim().replace(/\/$/, "")}/chauffeur/apercu-itineraire` : null;

export function DriverRoutePreview({ trip, token }: { trip: LiveTrip; token: string }) {
  const requestRoute = useCallback<RequestRoadRoute>(async (pickup, dropoff, signal) =>
    (await nativeRequest<{ route: RoadRoute }>(api, "maps", token, { action: "route", pickup, dropoff }, signal)).route, [token]);
  const route = useRoadRoute(trip.pickup, trip.dropoff, requestRoute);
  return <View>
    {previewUrl && <DomWebView key={route ? "road" : "direct"} source={{ uri: previewUrl }} useExpoModulesBridge={false}
      scrollEnabled={false} containerStyle={previewStyles.frame} accessibilityLabel="Carte du départ et de la destination"
      injectedJavaScriptObject={{ pickup: coordinates(trip.pickup), dropoff: coordinates(trip.dropoff), route }} />}
    <Text style={styles.line}>{formatRouteEstimate(trip.pickup, trip.dropoff, route)}</Text>
  </View>;
}

const previewStyles = StyleSheet.create({
  frame: { height: 170, flex: 0, overflow: "hidden", borderRadius: 11, backgroundColor: colors.mint, marginBottom: 6 },
});
