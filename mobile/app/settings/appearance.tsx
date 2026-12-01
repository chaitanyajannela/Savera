import { Check, Moon, Smartphone, Sun } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useUpdatePreferencesMutation } from "@/hooks/useSaveraQueries";
import { useThemeStore } from "@/store/themeStore";
import { useSaveraTheme } from "@/theme";
import type { ThemePreference } from "@/types/api";

export default function AppearanceSettingsScreen() {
  const theme = useSaveraTheme();
  const themeMode = useThemeStore((s) => s.themeMode);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);
  const updatePrefs = useUpdatePreferencesMutation();

  const handleSelect = async (mode: ThemePreference) => {
    await setThemeMode(mode);
    updatePrefs.mutate({ theme_mode: mode });
  };

  const options: Array<{ mode: ThemePreference; title: string; subtitle: string; Icon: typeof Sun }> = [
    {
      mode: "light",
      title: "Light Theme",
      subtitle: "Crisp neutral surface (#F8F8FC) with Electric Violet accents",
      Icon: Sun,
    },
    {
      mode: "dark",
      title: "Midnight Dark",
      subtitle: "Deep Midnight (#11121A) with Lavender & Mint highlights",
      Icon: Moon,
    },
    {
      mode: "system",
      title: "Match Device Setting",
      subtitle: "Follow your Android system appearance automatically",
      Icon: Smartphone,
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Appearance" subtitle="Choose Light, Midnight Dark, or System" />
      <ScrollView contentContainerStyle={styles.scroll}>
        {options.map(({ mode, title, subtitle, Icon }) => {
          const active = themeMode === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => void handleSelect(mode)}
              style={[
                styles.option,
                {
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceElevated,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                  borderRadius: theme.radii.lg,
                },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <Icon size={20} color={active ? theme.colors.primary : theme.colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <SaveraText variant="bodySemi">{title}</SaveraText>
                <SaveraText variant="caption" tone="secondary">
                  {subtitle}
                </SaveraText>
              </View>
              {active ? <Check size={18} color={theme.colors.primary} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 12 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderWidth: 1.5,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
