import "../global.css";
import "react-native-gesture-handler";

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";
import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from "@expo-google-fonts/manrope";
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Slot, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useMemo } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { IncomingCallOverlay } from "@/components/call/IncomingCallOverlay";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { syncWsEventToCache } from "@/hooks/useMessagingQueries";
import { saveraCallController } from "@/services/callController";
import { chatWsClient } from "@/services/wsClient";
import { useAuthStore } from "@/store/authStore";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import { useNetworkStore } from "@/store/networkStore";
import { useThemeStore } from "@/store/themeStore";
import { ThemeProvider, useSaveraTheme } from "@/theme";

function RootNavigator() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const segments = useSegments();
  const queryClient = useQueryClient();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (!isHydrated) return;
    const inAuthGroup = segments[0] === "(auth)";
    const isRoot = (segments as string[]).length === 0;

    if (!isAuthenticated && !inAuthGroup && !isRoot) {
      router.replace("/(auth)/welcome");
    } else if (isAuthenticated && (inAuthGroup || isRoot)) {
      router.replace("/(tabs)/home");
    }
  }, [isAuthenticated, isHydrated, router, segments]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !accessToken) {
      chatWsClient.disconnect();
      useChatRealtimeStore.getState().reset();
      saveraCallController.cleanup();
      return;
    }
    chatWsClient.connect(accessToken);
    const unsubscribe = chatWsClient.subscribe((event) => {
      syncWsEventToCache(queryClient, event, userId);
    });
    return () => {
      unsubscribe();
    };
  }, [accessToken, isAuthenticated, isHydrated, queryClient, userId]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.background,
        alignItems: Platform.OS === "web" ? "center" : "stretch",
      }}
    >
      <View
        style={{
          flex: 1,
          width: "100%",
          maxWidth: Platform.OS === "web" ? 460 : undefined,
          backgroundColor: theme.colors.background,
          borderLeftWidth: Platform.OS === "web" ? 1 : 0,
          borderRightWidth: Platform.OS === "web" ? 1 : 0,
          borderColor: theme.colors.border,
        }}
      >
        <StatusBar style={theme.isDark ? "light" : "dark"} />
        <OfflineBanner />
        <Slot />
        <IncomingCallOverlay />
      </View>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
    []
  );

  useEffect(() => {
    void useThemeStore.getState().hydrateTheme();
    void useAuthStore.getState().hydrate();
    const unsubscribeNet = useNetworkStore.getState().startListening();
    return () => {
      unsubscribeNet();
    };
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <RootNavigator />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
