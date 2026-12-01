import React from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useUpdatePreferencesMutation } from "@/hooks/useSaveraQueries";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";

export default function NotificationSettingsScreen() {
  const theme = useSaveraTheme();
  const prefs = useAuthStore((s) => s.user?.preferences);
  const updatePrefs = useUpdatePreferencesMutation();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Notifications" subtitle="Choose what SAVERA alerts you about" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <GlassCard style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Incoming messages</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Alerts for private 1:1 and group chats
              </SaveraText>
            </View>
            <Switch
              value={prefs?.push_messages_enabled ?? true}
              onValueChange={(val) => updatePrefs.mutate({ push_messages_enabled: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Voice & video calls</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                High-priority incoming call ring notifications
              </SaveraText>
            </View>
            <Switch
              value={prefs?.push_calls_enabled ?? true}
              onValueChange={(val) => updatePrefs.mutate({ push_calls_enabled: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Friend requests</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Notify when someone invites you to connect
              </SaveraText>
            </View>
            <Switch
              value={prefs?.push_friend_requests_enabled ?? true}
              onValueChange={(val) => updatePrefs.mutate({ push_friend_requests_enabled: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20 },
  card: { padding: 16, gap: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});
