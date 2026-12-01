import { useQueryClient } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system";
import { HardDrive, Trash2 } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useSaveraTheme } from "@/theme";
import { notifyMessage } from "@/utils/dialogs";

async function calculateDirBytes(dirUri: string): Promise<number> {
  try {
    const entries = await FileSystem.readDirectoryAsync(dirUri);
    let total = 0;
    for (const name of entries) {
      const target = `${dirUri}${dirUri.endsWith("/") ? "" : "/"}${name}`;
      const info = await FileSystem.getInfoAsync(target);
      if (info.exists) {
        if (info.isDirectory) {
          total += await calculateDirBytes(target);
        } else if (typeof info.size === "number") {
          total += info.size;
        }
      }
    }
    return total;
  } catch {
    return 0;
  }
}

export default function StorageSettingsScreen() {
  const theme = useSaveraTheme();
  const queryClient = useQueryClient();
  const [cacheBytes, setCacheBytes] = useState<number>(0);
  const [clearing, setClearing] = useState(false);

  const measureCache = useCallback(async () => {
    if (!FileSystem.cacheDirectory) {
      setCacheBytes(0);
      return;
    }
    const bytes = await calculateDirBytes(FileSystem.cacheDirectory);
    setCacheBytes(bytes);
  }, []);

  useEffect(() => {
    void measureCache();
  }, [measureCache]);

  const handleClearCache = async () => {
    setClearing(true);
    try {
      queryClient.clear();
      if (FileSystem.cacheDirectory) {
        const entries = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory);
        for (const name of entries) {
          await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${name}`, { idempotent: true });
        }
      }
      await measureCache();
      notifyMessage("Cleared", "Local cache has been cleared.");
    } finally {
      setClearing(false);
    }
  };

  const formattedMb = (cacheBytes / (1024 * 1024)).toFixed(2);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Storage Management" subtitle="Device cache & ephemeral media policy" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <GlassCard style={styles.card}>
          <View style={styles.topRow}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <HardDrive size={22} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <SaveraText variant="h2">{formattedMb} MB</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Temporary app cache on device
              </SaveraText>
            </View>
          </View>
          <SaveraText variant="caption" tone="secondary">
            Live call audio buffers are processed ephemerally and never persisted to storage by default.
          </SaveraText>
          <SaveraButton
            label="Clear Local Cache"
            variant="secondary"
            loading={clearing}
            onPress={handleClearCache}
            leftIcon={<Trash2 size={16} color={theme.colors.primary} />}
          />
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20 },
  card: { padding: 18, gap: 14 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
