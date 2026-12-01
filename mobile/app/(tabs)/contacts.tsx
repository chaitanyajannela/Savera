import { useRouter } from "expo-router";
import { Search, UserPlus } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { SaveraText } from "@/components/ui/SaveraText";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
} from "@/components/ui/ScreenState";
import { useContactsQuery } from "@/hooks/useSaveraQueries";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";

export default function ContactsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const isOffline = useNetworkStore((s) => s.isOffline);
  const { data, isLoading, isRefetching, error, refetch } = useContactsQuery();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const list = data?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.display_name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q)
    );
  }, [data?.items, query]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <SaveraText variant="h1">Contacts</SaveraText>
          <SaveraText variant="caption" tone="secondary">
            Private connections only — no public discovery feeds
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
            placeholder="Filter contacts by name or @username..."
            placeholderTextColor={theme.colors.textSecondary}
            style={[styles.searchInput, { color: theme.colors.textPrimary }]}
          />
        </View>

        {isOffline && !data ? (
          <OfflineState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingState message="Loading contacts..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load contacts."}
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
                icon={<UserPlus size={24} color={theme.colors.primary} />}
                title="No contacts added yet"
                description="Username search and friend invitations will connect private contacts directly in Phase 6. Manage your profile & languages in the meantime."
                actionLabel="Update My Languages"
                onAction={() => router.push("/settings/languages")}
              />
            }
            renderItem={({ item }) => (
              <GlassCard style={styles.row}>
                <Avatar
                  name={item.display_name}
                  uri={item.avatar_url}
                  size={48}
                  status={item.online_status}
                  showStatusDot
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <SaveraText variant="bodySemi">{item.display_name}</SaveraText>
                  <SaveraText variant="caption" tone="secondary">
                    @{item.username}
                  </SaveraText>
                  <LanguagePairBadge
                    nativeCode={item.native_language}
                    targetCode={item.preferred_translation_language}
                  />
                </View>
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
});
