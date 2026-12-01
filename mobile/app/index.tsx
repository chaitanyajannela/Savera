import { Redirect } from "expo-router";
import React from "react";
import { View } from "react-native";

import { LoadingState } from "@/components/ui/ScreenState";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";

export default function IndexScreen() {
  const theme = useSaveraTheme();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (!isHydrated) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <LoadingState message="Preparing SAVERA..." />
      </View>
    );
  }

  return <Redirect href={isAuthenticated ? "/(tabs)/home" : "/(auth)/welcome"} />;
}
