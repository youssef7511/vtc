import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

export const colors = {
  ink: "#10231d", muted: "#49635a", green: "#08664e", forest: "#0f342b", mint: "#e5f4eb",
  border: "#d7e5dc", paper: "#ffffff", canvas: "#f3f7f3",
};

export function BrandMark({ size = 40 }: { size?: number }) {
  return <Image source={require("./assets/icon.png")} style={{ width: size, height: size, borderRadius: size / 4 }} accessibilityLabel="Kours" />;
}

export function DriverLoader({ label }: { label: string }) {
  return <View style={styles.loader} accessibilityLiveRegion="polite">
    <BrandMark size={72} /><ActivityIndicator color={colors.green} /><Text style={styles.line}>{label}</Text>
  </View>;
}

export function Action({ label, onPress, disabled, alternate }: {
  label: string; onPress: () => void; disabled?: boolean; alternate?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, alternate && styles.alternate, (pressed || disabled) && styles.subdued]}>
    <Text style={[styles.buttonText, alternate && styles.alternateText]}>{label}</Text>
  </Pressable>;
}

export const styles = StyleSheet.create({
  background: { backgroundColor: colors.canvas, flex: 1 },
  page: { paddingHorizontal: 17, paddingTop: 14, paddingBottom: 28, gap: 13 },
  header: { paddingHorizontal: 17, paddingTop: 9, paddingBottom: 9, justifyContent: "space-between", alignItems: "center", flexDirection: "row", backgroundColor: colors.paper, borderBottomWidth: 1, borderColor: colors.border },
  brandRow: { alignItems: "center", flexDirection: "row", gap: 9, flexShrink: 1 },
  brand: { color: colors.ink, fontSize: 17, fontWeight: "800" },
  heading: { color: colors.ink, fontSize: 29, fontWeight: "800", letterSpacing: -.7 },
  title: { color: colors.ink, fontSize: 19, fontWeight: "700" },
  line: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  card: { padding: 16, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.paper, gap: 10 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.canvas, paddingHorizontal: 12, minHeight: 48, color: colors.ink, fontSize: 16, paddingVertical: 10 },
  button: { borderRadius: 11, minHeight: 47, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" },
  buttonText: { color: colors.paper, fontSize: 15, fontWeight: "700", textAlign: "center" },
  alternate: { backgroundColor: colors.mint },
  alternateText: { color: colors.green },
  subdued: { opacity: .58 },
  error: { color: "#8b282e", padding: 11, borderRadius: 9, backgroundColor: "#fff0f1", fontSize: 14 },
  loader: { flex: 1, minHeight: 145, alignItems: "center", justifyContent: "center", padding: 22, gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 9, alignItems: "center", flexWrap: "wrap" },
  light: { color: colors.paper },
  lightMuted: { color: "#cae1d5", fontSize: 14, lineHeight: 21 },
  hero: { backgroundColor: colors.forest, padding: 19, borderRadius: 17, gap: 10 },
  eyebrow: { color: "#acf0d0", fontSize: 13, fontWeight: "700" },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 18, backgroundColor: colors.mint, alignSelf: "flex-start" },
  pillLabel: { color: colors.green, fontSize: 12, fontWeight: "700" },
  archiveDay: { gap: 8 },
});

export function DriverTabs<T extends string>({ items, selected, onSelect, label, bottom = false }: {
  items: readonly (readonly [T, string])[]; selected: T; onSelect: (item: T) => void; label: string; bottom?: boolean;
}) {
  return <View accessibilityRole="tablist" accessibilityLabel={label} style={[tabStyles.group, bottom && tabStyles.bottom]}>
    {items.map(([id, text]) => {
      const active = selected === id;
      return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onSelect(id)}
        style={[tabStyles.item, bottom && tabStyles.bottomItem, active && styles.alternate]}>
        {bottom && <View style={[tabStyles.indicator, active && tabStyles.activeIndicator]} />}
        <Text style={[tabStyles.label, active && styles.alternateText]}>{text}</Text>
      </Pressable>;
    })}
  </View>;
}

const tabStyles = StyleSheet.create({
  group: { flexDirection: "row", gap: 3, padding: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.paper },
  bottom: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 0, borderWidth: 0, borderTopWidth: 1 },
  item: { flex: 1, minHeight: 43, alignItems: "center", justifyContent: "center", borderRadius: 9, paddingHorizontal: 2, paddingVertical: 5 },
  bottomItem: { minHeight: 51, gap: 6 },
  label: { fontSize: 13, color: colors.muted, fontWeight: "700", textAlign: "center" },
  indicator: { height: 3, width: 15, borderRadius: 2, backgroundColor: colors.border },
  activeIndicator: { width: 22, backgroundColor: colors.green },
});
