import { WifiOff } from "lucide-react-native";
import React from "react";
import { StyleSheet, View } from "react-native";

import { SaveraText } from "@/components/ui/SaveraText";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";

export function OfflineBanner() {
  const isOffline = useNetworkStore((s) => s.isOffline);
  const theme = useSaveraTheme();

  if (!isOffline) return null;

  return (
    <View style={[styles.banner, { backgroundColor: theme.colors.coral }]}>
      <WifiOff size={14} color="#FFFFFF" />
      <SaveraText variant="caption" tone="onPrimary" style={styles.text}>
        Offline mode — waiting for network connection
      </SaveraText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 6,
  },
  text: {
    fontWeight: "600",
  },
});
