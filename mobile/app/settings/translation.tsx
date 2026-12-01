import { Check, ShieldAlert } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { TRANSLATION_MODE_DETAILS } from "@/constants/languages";
import { useUpdatePreferencesMutation } from "@/hooks/useSaveraQueries";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import type { TranslationMode } from "@/types/api";

export default function TranslationSettingsScreen() {
  const theme = useSaveraTheme();
  const prefs = useAuthStore((s) => s.user?.preferences);
  const updatePrefs = useUpdatePreferencesMutation();

  const currentMode = prefs?.default_translation_mode ?? "voice_and_subtitles";

  const setMode = (mode: TranslationMode) => {
    updatePrefs.mutate({ default_translation_mode: mode });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader
        title="AI Translation Preferences"
        subtitle="Customize modes and AI audio privacy"
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <SaveraText variant="h3">Default Call Translation Mode</SaveraText>

        <View style={styles.modeList}>
          {TRANSLATION_MODE_DETAILS.map((item) => {
            const selected = item.mode === currentMode;
            return (
              <Pressable
                key={item.mode}
                onPress={() => setMode(item.mode)}
                style={[
                  styles.modeCard,
                  {
                    backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceElevated,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radii.lg,
                  },
                ]}
              >
                <View style={styles.modeHeader}>
                  <SaveraText variant="meta" tone="accent">
                    {item.badge}
                  </SaveraText>
                  {selected ? <Check size={18} color={theme.colors.primary} /> : null}
                </View>
                <SaveraText variant="bodySemi">{item.title}</SaveraText>
                <SaveraText variant="caption" tone="secondary">
                  {item.description}
                </SaveraText>
              </Pressable>
            );
          })}
        </View>

        <GlassCard style={styles.switchCard}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Auto-translate incoming messages</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Keep original message intact while displaying translated text
              </SaveraText>
            </View>
            <Switch
              value={prefs?.auto_translate_messages ?? true}
              onValueChange={(val) => updatePrefs.mutate({ auto_translate_messages: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Enable AI translation on calls by default</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                You can toggle translation live during any voice or video call
              </SaveraText>
            </View>
            <Switch
              value={prefs?.auto_translate_calls ?? true}
              onValueChange={(val) => updatePrefs.mutate({ auto_translate_calls: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">AI voice processing consent</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Required for speech recognition, translation, and synthesis; audio is never stored
              </SaveraText>
            </View>
            <Switch
              value={prefs?.ai_audio_processing_consent ?? true}
              onValueChange={(val) => updatePrefs.mutate({ ai_audio_processing_consent: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Retain call subtitles transcript</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Off by default for privacy
              </SaveraText>
            </View>
            <Switch
              value={prefs?.retain_call_transcripts ?? false}
              onValueChange={(val) => updatePrefs.mutate({ retain_call_transcripts: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>
        </GlassCard>

        <GlassCard style={styles.privacyNotice}>
          <ShieldAlert size={18} color={theme.colors.mint} />
          <SaveraText variant="caption" tone="secondary" style={{ flex: 1 }}>
            SAVERA never records calls by default. When AI translation is active during a call, both participants see an explicit indicator and can disable it at any time.
          </SaveraText>
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16, paddingBottom: 32 },
  modeList: { gap: 10 },
  modeCard: { padding: 16, borderWidth: 1.5, gap: 4 },
  modeHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  switchCard: { padding: 16, gap: 16 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  privacyNotice: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14 },
});
