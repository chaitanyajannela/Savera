import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import {
  BellOff,
  MessageCircle,
  Pin,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react-native";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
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
import {
  findTranslationForLanguage,
  getViewerTargetLanguage,
  useMessagingConversationsQuery,
  useMuteConversationMutation,
  usePinConversationMutation,
} from "@/hooks/useMessagingQueries";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";
import type { ConversationItem, OnlineStatus } from "@/types/api";
import { triggerSelectionHaptic } from "@/utils/haptics";

function toOnlineStatus(val: string | undefined): OnlineStatus {
  if (val === "online" || val === "away" || val === "in_call") return val;
  return "offline";
}

type FilterTab = "all" | "unread" | "pinned" | "group";

function formatShortTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function getPreviewSummary(
  convo: ConversationItem,
  currentUser: ReturnType<typeof useAuthStore.getState>["user"]
): { text: string; translated: boolean } {
  const msg = convo.last_message;
  if (!msg) return { text: "Start a translated conversation", translated: false };
  if (msg.deleted_at) return { text: "Message deleted", translated: false };

  const targetLang = getViewerTargetLanguage(currentUser, msg.detected_language);
  const isFromOther = Boolean(currentUser?.id && msg.sender_id !== currentUser.id);
  const tr = findTranslationForLanguage(msg.translations, targetLang) ?? msg.translations[0];
  if (isFromOther && tr) {
    return { text: tr.translated_text, translated: true };
  }
  if (msg.original_text) {
    return { text: msg.original_text, translated: false };
  }
  if (msg.attachments.length > 0) {
    const kind = msg.attachments[0].attachment_type;
    if (kind === "image") return { text: "📷 Photo", translated: false };
    if (kind === "voice") return { text: "🎤 Voice message", translated: false };
    if (kind === "video") return { text: "🎬 Video", translated: false };
    return { text: "📎 Document", translated: false };
  }
  return { text: "New message", translated: false };
}

export default function ChatsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const currentUser = useAuthStore((s) => s.user);
  const isOffline = useNetworkStore((s) => s.isOffline);
  const wsConnected = useChatRealtimeStore((s) => s.isConnected);
  const typingMap = useChatRealtimeStore((s) => s.typingByConversation);
  const presenceMap = useChatRealtimeStore((s) => s.presenceByUser);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  const { data, isLoading, isRefetching, error, refetch } = useMessagingConversationsQuery();
  const pinMutation = usePinConversationMutation();
  const muteMutation = useMuteConversationMutation();

  const filteredConversations = useMemo(() => {
    const items = data?.items ?? [];
    const needle = searchQuery.trim().toLowerCase();
    return items.filter((convo) => {
      if (filterTab === "unread" && convo.unread_count <= 0) return false;
      if (filterTab === "pinned" && !convo.is_pinned) return false;
      if (filterTab === "group" && convo.conversation_type !== "group") return false;
      if (!needle) return true;
      const inTitle = convo.title.toLowerCase().includes(needle);
      const inPeer = convo.peer?.username.toLowerCase().includes(needle) ?? false;
      const inOrig = convo.last_message?.original_text?.toLowerCase().includes(needle) ?? false;
      const inTrans =
        convo.last_message?.translations.some((t) =>
          t.translated_text.toLowerCase().includes(needle)
        ) ?? false;
      return inTitle || inPeer || inOrig || inTrans;
    });
  }, [data?.items, filterTab, searchQuery]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.titleRow}>
            <SaveraText variant="h1">Chats</SaveraText>
            <View
              style={[
                styles.syncPill,
                {
                  backgroundColor: wsConnected
                    ? "rgba(130, 230, 193, 0.16)"
                    : theme.colors.surfaceMuted,
                },
              ]}
            >
              <View
                style={[
                  styles.syncDot,
                  {
                    backgroundColor: wsConnected
                      ? theme.colors.mint
                      : theme.colors.textSecondary,
                  },
                ]}
              />
              <SaveraText variant="meta" tone={wsConnected ? "mint" : "secondary"}>
                {wsConnected ? "LIVE" : "SYNCING"}
              </SaveraText>
            </View>
          </View>
          <SaveraText variant="caption" tone="secondary">
            Private bilingual 1:1 and invited group chats
          </SaveraText>
        </View>

        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            router.push("/chat/new" as Href);
          }}
          accessibilityLabel="Start new private chat"
        >
          <LinearGradient
            colors={theme.gradients.primary}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.newChatBtn}
          >
            <Plus size={20} color="#FFFFFF" />
          </LinearGradient>
        </Pressable>
      </View>

      <View style={styles.controlsWrap}>
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Search size={17} color={theme.colors.textSecondary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search people, chats, or translations..."
            placeholderTextColor={theme.colors.textSecondary}
            style={[
              styles.searchInput,
              { color: theme.colors.textPrimary, fontFamily: theme.typography.body },
            ]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
              <X size={16} color={theme.colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { key: "all", label: "All" },
              { key: "unread", label: "Unread" },
              { key: "pinned", label: "Pinned" },
              { key: "group", label: "Groups" },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  triggerSelectionHaptic();
                  setFilterTab(tab.key);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.colors.primary
                      : theme.colors.surfaceElevated,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <SaveraText
                  variant="meta"
                  style={{ color: active ? "#FFFFFF" : theme.colors.textSecondary }}
                >
                  {tab.label}
                </SaveraText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {isOffline && !data ? (
        <View style={styles.statePad}>
          <OfflineState onRetry={() => void refetch()} />
        </View>
      ) : isLoading ? (
        <View style={styles.statePad}>
          <LoadingState message="Loading private conversations..." />
        </View>
      ) : error ? (
        <View style={styles.statePad}>
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load chats."}
            onRetry={() => void refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={filteredConversations}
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
              icon={<MessageCircle size={24} color={theme.colors.primary} />}
              title={searchQuery ? "No matching chats" : "No conversations yet"}
              description="Start a private 1:1 chat or invited group — incoming messages auto-translate into your language."
              actionLabel="New Private Chat"
              onAction={() => router.push("/chat/new" as Href)}
            />
          }
          renderItem={({ item }) => {
            const typingUsers = Object.keys(typingMap[item.id] ?? {});
            const isPeerTyping = typingUsers.length > 0;
            const livePeerStatus = item.peer
              ? presenceMap[item.peer.id]?.online_status ?? item.peer.online_status
              : undefined;
            const preview = getPreviewSummary(item, currentUser);
            const peerLang = item.peer?.native_language;

            return (
              <Pressable
                onPress={() => router.push(`/chat/${item.id}` as Href)}
                accessibilityLabel={`Open chat with ${item.title}`}
              >
                <GlassCard style={styles.row}>
                  <Avatar
                    name={item.title}
                    uri={resolveMediaUrl(item.avatar_url)}
                    size={50}
                    status={toOnlineStatus(livePeerStatus)}
                    showStatusDot={item.conversation_type === "direct"}
                  />

                  <View style={styles.rowCenter}>
                    <View style={styles.rowTop}>
                      <View style={styles.nameCluster}>
                        {item.conversation_type === "group" ? (
                          <Users size={14} color={theme.colors.lavender} />
                        ) : null}
                        <SaveraText variant="bodySemi" numberOfLines={1} style={styles.titleText}>
                          {item.title}
                        </SaveraText>
                        {peerLang ? (
                          <View
                            style={[
                              styles.langTag,
                              { backgroundColor: theme.colors.primarySoft },
                            ]}
                          >
                            <SaveraText variant="meta" tone="accent">
                              {peerLang.toUpperCase()}
                            </SaveraText>
                          </View>
                        ) : null}
                      </View>
                      <SaveraText variant="meta" tone="secondary">
                        {formatShortTime(item.last_message_at)}
                      </SaveraText>
                    </View>

                    <View style={styles.rowBottom}>
                      <View style={styles.previewWrap}>
                        {isPeerTyping ? (
                          <SaveraText variant="caption" tone="mint" numberOfLines={1}>
                            typing...
                          </SaveraText>
                        ) : (
                          <>
                            {preview.translated ? (
                              <Sparkles size={12} color={theme.colors.primary} />
                            ) : null}
                            <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                              {preview.text}
                            </SaveraText>
                          </>
                        )}
                      </View>

                      <View style={styles.rightBadges}>
                        <Pressable
                          onPress={() => {
                            triggerSelectionHaptic();
                            pinMutation.mutate({
                              conversationId: item.id,
                              enabled: !item.is_pinned,
                            });
                          }}
                          hitSlop={8}
                          accessibilityLabel={item.is_pinned ? "Unpin chat" : "Pin chat"}
                        >
                          <Pin
                            size={14}
                            color={
                              item.is_pinned
                                ? theme.colors.primary
                                : theme.colors.textSecondary
                            }
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            triggerSelectionHaptic();
                            muteMutation.mutate({
                              conversationId: item.id,
                              enabled: !item.is_muted,
                            });
                          }}
                          hitSlop={8}
                          accessibilityLabel={item.is_muted ? "Unmute chat" : "Mute chat"}
                        >
                          <BellOff
                            size={14}
                            color={
                              item.is_muted
                                ? theme.colors.coral
                                : theme.colors.textSecondary
                            }
                          />
                        </Pressable>

                        {item.unread_count > 0 ? (
                          <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
                            <SaveraText variant="meta" style={styles.badgeText}>
                              {item.unread_count > 99 ? "99+" : item.unread_count}
                            </SaveraText>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </View>
                </GlassCard>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerLeft: { gap: 2, flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  syncPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  syncDot: { width: 6, height: 6, borderRadius: 3 },
  newChatBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  controlsWrap: {
    paddingHorizontal: 20,
    gap: 10,
    paddingBottom: 8,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statePad: { padding: 20 },
  listContent: { padding: 20, paddingTop: 8, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  rowCenter: { flex: 1, gap: 6 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  nameCluster: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  titleText: { flexShrink: 1 },
  langTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rowBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  previewWrap: { flexDirection: "row", alignItems: "center", gap: 5, flex: 1 },
  rightBadges: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#FFFFFF" },
});
