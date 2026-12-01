import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";

export function SettingsHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = useSaveraTheme();
  const router = useRouter();

  return (
    <View style={[styles.container, { borderBottomColor: theme.colors.border }]}>
      <Pressable
        onPress={() => router.back()}
        hitSlop={10}
        style={[styles.backBtn, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <ArrowLeft size={18} color={theme.colors.textPrimary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <SaveraText variant="h2">{title}</SaveraText>
        {subtitle ? (
          <SaveraText variant="caption" tone="secondary">
            {subtitle}
          </SaveraText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
