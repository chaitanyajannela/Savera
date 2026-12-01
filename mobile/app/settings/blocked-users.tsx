import { UserCheck } from "lucide-react-native";
import React from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraText } from "@/components/ui/SaveraText";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/ScreenState";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useBlockedUsersQuery } from "@/hooks/useSaveraQueries";
import { useSaveraTheme } from "@/theme";

export default function BlockedUsersScreen() {
  const theme = useSaveraTheme();
  const { data, isLoading, error, refetch } = useBlockedUsersQuery();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Blocked Users" subtitle="People prevented from contacting you" />
      <View style={styles.content}>
        {isLoading ? (
          <LoadingState message="Loading blocked list..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load blocked users."}
            onRetry={() => void refetch()}
          />
        ) : (
          <FlatList
            data={data?.items ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 10 }}
            ListEmptyComponent={
              <EmptyState
                icon={<UserCheck size={24} color={theme.colors.mint} />}
                title="No blocked users"
                description="Anyone you block in Contacts or Chats will appear here."
              />
            }
            renderItem={({ item }) => (
              <GlassCard style={styles.row}>
                <Avatar name={item.display_name} uri={item.avatar_url} size={44} />
                <View style={{ flex: 1 }}>
                  <SaveraText variant="bodySemi">{item.display_name}</SaveraText>
                  <SaveraText variant="caption" tone="secondary">
                    @{item.username}
                  </SaveraText>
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
  content: { flex: 1, padding: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
