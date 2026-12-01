import { Sparkles } from "lucide-react-native";
import React from "react";
import { StyleSheet, View } from "react-native";

import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { SaveraText } from "@/components/ui/SaveraText";
import { getLanguageDisplay } from "@/constants/languages";
import { useSaveraTheme } from "@/theme";

interface TranslationIndicatorProps {
  sourceCode: string;
  targetCode: string;
  label?: string;
  active?: boolean;
  compact?: boolean;
}

export function TranslationIndicator({
  sourceCode,
  targetCode,
  label = "AI LIVE TRANSLATION",
  active = true,
  compact = false,
}: TranslationIndicatorProps) {
  const theme = useSaveraTheme();
  const source = getLanguageDisplay(sourceCode);
  const target = getLanguageDisplay(targetCode);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.isDark ? "rgba(121, 92, 255, 0.16)" : "rgba(17, 18, 26, 0.94)",
          borderColor: "rgba(183, 165, 255, 0.35)",
          borderRadius: theme.radii.md,
          paddingVertical: compact ? 8 : 12,
          paddingHorizontal: compact ? 12 : 16,
        },
      ]}
    >
      <View style={styles.leftColumn}>
        <View style={styles.labelRow}>
          <View
            style={[
              styles.pulseDot,
              { backgroundColor: active ? theme.colors.mint : theme.colors.textSecondary },
            ]}
          />
          <Sparkles size={12} color={theme.colors.lavender} />
          <SaveraText variant="meta" tone="onMidnight" style={styles.statusLabel}>
            {label}
          </SaveraText>
        </View>
        <SaveraText variant="meta" tone="mint" style={styles.pairLabel}>
          {`${source.name.toUpperCase()} ⇄ ${target.name.toUpperCase()}`}
        </SaveraText>
      </View>
      <AnimatedWaveform active={active} barCount={6} height={compact ? 18 : 24} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
  },
  leftColumn: {
    flex: 1,
    marginRight: 12,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: 10,
    letterSpacing: 0.9,
  },
  pairLabel: {
    fontSize: 12,
    letterSpacing: 0.6,
  },
});
