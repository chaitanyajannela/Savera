import { useRouter } from "expo-router";
import { MessageSquarePlus, Search } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from "react-native";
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
import { useConversationsQuery } from "@/hooks/useSaveraQueries";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";

export default function ChatsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const isOffline = useNetworkStore((s) => s.isOffline);
  const { data, isLoading, isRefetching, error, refetch } = useConversationsQuery();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const items = data?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.last_message_preview ?? "").toLowerCase().includes(q)
    );
  }, [data?.items, query]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <SaveraText variant="h1">Chats</SaveraText>
          <SaveraText variant="caption" tone="secondary">
            Private one-to-one & invited group conversations
          </SaveraText>
        </View>

        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Search size={18} color={theme.colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search conversations..."
            placeholderTextColor={theme.colors.textSecondary}
            style={[styles.searchInput, { color: theme.colors.textPrimary }]}
          />
        </View>

        {isOffline && !data ? (
          <OfflineState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingState message="Loading conversations..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load conversations."}
            onRetry={() => void refetch()}
          />
        ) : (
          <FlatList
            data={filtered}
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
                icon={<MessageSquarePlus size={24} color={theme.colors.primary} />}
                title="No conversations yet"
                description="Private chat threads with automatic AI message translation activate once Phase 2 messaging and contacts are connected."
                actionLabel="View Contacts"
                onAction={() => router.push("/(tabs)/contacts")}
              />
            }
            renderItem={({ item }) => (
              <GlassCard style={styles.row}>
                <Avatar name={item.title} uri={item.avatar_url} size={48} />
                <View style={{ flex: 1 }}>
                  <SaveraText variant="bodySemi">{item.title}</SaveraText>
                  <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                    {item.last_message_preview ?? "No messages yet"}
                  </SaveraText>
                </View>
                {item.unread_count > 0 ? (
                  <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
                    <SaveraText variant="meta" tone="onPrimary">
                      {item.unread_count}
                    </SaveraText>
                  </View>
                ) : null}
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
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 15 },
  listContent: { gap: 10, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
});
