import { CheckCircle2, ChevronDown, Clock } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePickerModal } from "@/components/ui/Pickers";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { FALLBACK_LANGUAGES, getLanguageDisplay } from "@/constants/languages";
import { useLanguagesQuery, useUpdateProfileMutation } from "@/hooks/useSaveraQueries";
import { ApiError } from "@/services/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import { notifyMessage } from "@/utils/dialogs";

export default function LanguagesSettingsScreen() {
  const theme = useSaveraTheme();
  const user = useAuthStore((s) => s.user);
  const { data: langData } = useLanguagesQuery();
  const languages = langData?.languages ?? FALLBACK_LANGUAGES;
  const updateProfile = useUpdateProfileMutation();

  const [nativeCode, setNativeCode] = useState(user?.native_language ?? "en");
  const [targetCode, setTargetCode] = useState(user?.preferred_translation_language ?? "id");
  const [pickerTarget, setPickerTarget] = useState<"native" | "preferred" | null>(null);

  const nativeDisplay = getLanguageDisplay(nativeCode, languages);
  const targetDisplay = getLanguageDisplay(targetCode, languages);

  const handleSave = async () => {
    try {
      await updateProfile.mutateAsync({
        native_language: nativeCode,
        preferred_translation_language: targetCode,
      });
      notifyMessage("Saved", "Language preferences updated.");
    } catch (err) {
      notifyMessage("Error", err instanceof ApiError ? err.message : "Could not update languages.");
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader
        title="Language Preferences"
        subtitle="Set your spoken and incoming translation languages"
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <GlassCard style={styles.card}>
          <SaveraText variant="caption" tone="secondary">
            MY NATIVE SPOKEN LANGUAGE
          </SaveraText>
          <Pressable
            onPress={() => setPickerTarget("native")}
            style={[
              styles.selector,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <SaveraText variant="bodySemi">
              {`${nativeDisplay.flag_emoji} ${nativeDisplay.name} (${nativeDisplay.native_name})`}
            </SaveraText>
            <ChevronDown size={18} color={theme.colors.textSecondary} />
          </Pressable>

          <SaveraText variant="caption" tone="secondary" style={{ marginTop: 12 }}>
            PREFERRED TRANSLATION LANGUAGE
          </SaveraText>
          <Pressable
            onPress={() => setPickerTarget("preferred")}
            style={[
              styles.selector,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <SaveraText variant="bodySemi">
              {`${targetDisplay.flag_emoji} ${targetDisplay.name} (${targetDisplay.native_name})`}
            </SaveraText>
            <ChevronDown size={18} color={theme.colors.textSecondary} />
          </Pressable>

          <View style={{ marginTop: 14 }}>
            <SaveraButton
              label="Save Language Pair"
              onPress={handleSave}
              loading={updateProfile.isPending}
            />
          </View>
        </GlassCard>

        <SaveraText variant="h3" style={{ marginTop: 6 }}>
          Language Readiness Registry
        </SaveraText>
        <SaveraText variant="caption" tone="secondary">
          Languages are promoted to live voice translation only after STT, MT, and TTS verification tests pass.
        </SaveraText>

        <View style={styles.registryList}>
          {languages.map((lang) => (
            <View
              key={lang.code}
              style={[
                styles.registryRow,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <SaveraText variant="h2">{lang.flag_emoji}</SaveraText>
              <View style={{ flex: 1 }}>
                <SaveraText variant="bodySemi">{lang.name}</SaveraText>
                <SaveraText variant="caption" tone="secondary">
                  {lang.release_tier === "initial" ? "Initial Release" : "Planned Roadmap"} •{" "}
                  {lang.is_live_translation_ready ? "Voice Ready" : "STT/MT/TTS Testing Pending"}
                </SaveraText>
              </View>
              {lang.is_live_translation_ready ? (
                <CheckCircle2 size={18} color={theme.colors.mint} />
              ) : (
                <Clock size={18} color={theme.colors.textSecondary} />
              )}
            </View>
          ))}
        </View>
      </ScrollView>

      <LanguagePickerModal
        visible={pickerTarget !== null}
        title={pickerTarget === "native" ? "Native Language" : "Preferred Translation Language"}
        selectedCode={pickerTarget === "native" ? nativeCode : targetCode}
        languages={languages}
        onSelect={(code) => {
          if (pickerTarget === "native") setNativeCode(code);
          else setTargetCode(code);
        }}
        onClose={() => setPickerTarget(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 14, paddingBottom: 32 },
  card: { padding: 16, gap: 8 },
  selector: {
    minHeight: 50,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  registryList: { gap: 10 },
  registryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
});
