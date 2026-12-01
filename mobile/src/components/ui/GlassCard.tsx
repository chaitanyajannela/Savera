import { BlurView } from "expo-blur";
import React from "react";
import { Platform, StyleSheet, View, type ViewProps } from "react-native";

import { useSaveraTheme } from "@/theme";

interface GlassCardProps extends ViewProps {
  intensity?: number;
  padded?: boolean;
}

export function GlassCard({
  intensity = 24,
  padded = true,
  style,
  children,
  ...rest
}: GlassCardProps) {
  const theme = useSaveraTheme();

  if (Platform.OS === "android") {
    // Selective crisp translucent surface on Android avoids heavy blur overhead at 60 FPS
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.glassBackground,
            borderColor: theme.colors.glassBorder,
            borderRadius: theme.radii.lg,
            padding: padded ? 18 : 0,
          },
          style,
        ]}
        {...rest}
      >
        {children}
      </View>
    );
  }

  return (
    <BlurView
      intensity={intensity}
      tint={theme.isDark ? "dark" : "light"}
      style={[
        styles.card,
        {
          borderColor: theme.colors.glassBorder,
          borderRadius: theme.radii.lg,
          padding: padded ? 18 : 0,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: "hidden",
  },
});
