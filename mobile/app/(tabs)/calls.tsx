import { useRouter } from "expo-router";
import { PhoneCall, SlidersHorizontal, Video } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraText } from "@/components/ui/SaveraText";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
} from "@/components/ui/ScreenState";
import { TranslationIndicator } from "@/components/ui/TranslationIndicator";
import { TRANSLATION_MODE_DETAILS } from "@/constants/languages";
import { useCallsQuery } from "@/hooks/useSaveraQueries";
import { useAuthStore } from "@/store/authStore";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";

export default function CallsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isOffline = useNetworkStore((s) => s.isOffline);
  const { data, isLoading, isRefetching, error, refetch } = useCallsQuery();
  const [filter, setFilter] = useState<"all" | "missed">("all");

  const activeModeInfo = useMemo(() => {
    const mode = user?.preferences.default_translation_mode ?? "voice_and_subtitles";
    return TRANSLATION_MODE_DETAILS.find((m) => m.mode === mode) ?? TRANSLATION_MODE_DETAILS[1];
  }, [user?.preferences.default_translation_mode]);

  const items = useMemo(() => {
    const all = data?.items ?? [];
    if (filter === "missed") {
      return all.filter((c) => c.status === "missed");
    }
    return all;
  }, [data?.items, filter]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <SaveraText variant="h1">Calls</SaveraText>
          <SaveraText variant="caption" tone="secondary">
            WebRTC Voice & Video Calls with AI Live Translation
          </SaveraText>
        </View>

        {user ? (
          <TranslationIndicator
            sourceCode={user.native_language}
            targetCode={user.preferred_translation_language}
            label="DEFAULT CALL TRANSLATION PAIR"
            active={user.preferences.auto_translate_calls}
          />
        ) : null}

        <Pressable
          onPress={() => router.push("/settings/translation")}
          style={[
            styles.modeBanner,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <SaveraText variant="meta" tone="accent">
              {activeModeInfo.badge} • {activeModeInfo.title.toUpperCase()}
            </SaveraText>
            <SaveraText variant="caption" tone="secondary" numberOfLines={2}>
              {activeModeInfo.description}
            </SaveraText>
          </View>
          <SlidersHorizontal size={18} color={theme.colors.primary} />
        </Pressable>

        <View style={styles.filterRow}>
          {(["all", "missed"] as const).map((tab) => {
            const selected = filter === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setFilter(tab)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: selected ? theme.colors.primary : theme.colors.surfaceElevated,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <SaveraText variant="meta" tone={selected ? "onPrimary" : "secondary"}>
                  {tab === "all" ? "ALL CALLS" : "MISSED"}
                </SaveraText>
              </Pressable>
            );
          })}
        </View>

        {isOffline && !data ? (
          <OfflineState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingState message="Loading call history..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load calls."}
            onRetry={() => void refetch()}
          />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={theme.colors.primary}
              />
            }
            ListEmptyComponent={
              <EmptyState
                icon={<PhoneCall size={24} color={theme.colors.mint} />}
                title={filter === "missed" ? "No missed calls" : "No call history yet"}
                description="Real-time WebRTC voice & video calling with live AI voice translation activates in Phases 3-5. Configure your preferred translation mode anytime."
                actionLabel="Configure Translation Mode"
                onAction={() => router.push("/settings/translation")}
              />
            }
            renderItem={({ item }) => (
              <GlassCard style={styles.row}>
                <Avatar name={item.peer_name} uri={item.peer_avatar_url} size={46} />
                <View style={{ flex: 1 }}>
                  <SaveraText variant="bodySemi">{item.peer_name}</SaveraText>
                  <SaveraText variant="caption" tone="secondary">
                    {item.call_type === "video" ? "Video Call" : "Voice Call"} • {item.status}
                  </SaveraText>
                </View>
                {item.call_type === "video" ? (
                  <Video size={18} color={theme.colors.primary} />
                ) : (
                  <PhoneCall size={18} color={theme.colors.mint} />
                )}
              </GlassCard>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 20, gap: 14 },
  header: { gap: 4 },
  modeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  filterRow: { flexDirection: "row", gap: 10 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  listContent: { gap: 10, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
