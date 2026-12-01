import { Stack } from "expo-router";
import React from "react";

import { useSaveraTheme } from "@/theme";

export default function SettingsLayout() {
  const theme = useSaveraTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
        animation: "slide_from_right",
      }}
    />
  );
}
