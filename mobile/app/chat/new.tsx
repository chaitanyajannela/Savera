import { type Href, useRouter } from "expo-router";
import { ArrowLeft, Check, Search, UserPlus, Users, X } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { EmptyState, LoadingState } from "@/components/ui/ScreenState";
import {
  useCreateDirectConversationMutation,
  useCreateGroupConversationMutation,
  useUserSearchQuery,
} from "@/hooks/useMessagingQueries";
import { ApiError } from "@/services/apiClient";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useSaveraTheme } from "@/theme";
import type { OnlineStatus, UserLookup } from "@/types/api";
import { notifyMessage } from "@/utils/dialogs";
import { triggerSelectionHaptic } from "@/utils/haptics";

function toOnlineStatus(val: string | undefined): OnlineStatus {
  if (val === "online" || val === "away" || val === "in_call") return val;
  return "offline";
}

export default function NewChatScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();

  const [mode, setMode] = useState<"direct" | "group">("direct");
  const [searchQuery, setSearchQuery] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<UserLookup[]>([]);

  const { data: users, isLoading } = useUserSearchQuery(searchQuery.trim());
  const createDirect = useCreateDirectConversationMutation();
  const createGroup = useCreateGroupConversationMutation();

  const selectedIds = useMemo(
    () => new Set(selectedUsers.map((u) => u.id)),
    [selectedUsers]
  );

  const handleToggleUser = (user: UserLookup) => {
    triggerSelectionHaptic();
    if (selectedIds.has(user.id)) {
      setSelectedUsers((prev) => prev.filter((item) => item.id !== user.id));
    } else {
      setSelectedUsers((prev) => [...prev, user]);
    }
  };

  const handleStartDirect = async (user: UserLookup) => {
    triggerSelectionHaptic();
    try {
      const convo = await createDirect.mutateAsync(user.id);
      router.replace(`/chat/${convo.id}` as Href);
    } catch (err) {
      notifyMessage(
        "Unable to start chat",
        err instanceof ApiError ? err.message : "Could not create direct conversation."
      );
    }
  };

  const handleCreateGroup = async () => {
    if (!groupTitle.trim()) {
      notifyMessage("Group Title Required", "Enter a name for your private group.");
      return;
    }
    if (selectedUsers.length === 0) {
      notifyMessage("Invite Members", "Select at least one person for this private group.");
      return;
    }
    try {
      const convo = await createGroup.mutateAsync({
        title: groupTitle.trim(),
        memberIds: selectedUsers.map((u) => u.id),
      });
      router.replace(`/chat/${convo.id}` as Href);
    } catch (err) {
      notifyMessage(
        "Unable to create group",
        err instanceof ApiError ? err.message : "Could not create private group chat."
      );
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/chats"))}
          hitSlop={10}
          style={[
            styles.backBtn,
            { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
          ]}
        >
          <ArrowLeft size={20} color={theme.colors.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <SaveraText variant="h2">New Conversation</SaveraText>
          <SaveraText variant="caption" tone="secondary">
            Private direct or invited group chat
          </SaveraText>
        </View>
      </View>

      <View style={styles.bodyPad}>
        <View
          style={[
            styles.segmentWrap,
            { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
          ]}
        >
          <Pressable
            onPress={() => setMode("direct")}
            style={[
              styles.segmentBtn,
              mode === "direct" ? { backgroundColor: theme.colors.primary } : null,
            ]}
          >
            <UserPlus
              size={16}
              color={mode === "direct" ? "#FFFFFF" : theme.colors.textSecondary}
            />
            <SaveraText
              variant="bodySemi"
              style={{ color: mode === "direct" ? "#FFFFFF" : theme.colors.textSecondary }}
            >
              Direct 1:1
            </SaveraText>
          </Pressable>

          <Pressable
            onPress={() => setMode("group")}
            style={[
              styles.segmentBtn,
              mode === "group" ? { backgroundColor: theme.colors.primary } : null,
            ]}
          >
            <Users size={16} color={mode === "group" ? "#FFFFFF" : theme.colors.textSecondary} />
            <SaveraText
              variant="bodySemi"
              style={{ color: mode === "group" ? "#FFFFFF" : theme.colors.textSecondary }}
            >
              Private Group
            </SaveraText>
          </Pressable>
        </View>

        {mode === "group" ? (
          <View style={styles.groupBox}>
            <SaveraInput
              label="Private Group Name"
              value={groupTitle}
              onChangeText={setGroupTitle}
              placeholder="Jakarta Trip • Family Chat"
            />
            {selectedUsers.length > 0 ? (
              <View style={styles.chipRow}>
                {selectedUsers.map((u) => (
                  <Pressable
                    key={u.id}
                    onPress={() => handleToggleUser(u)}
                    style={[
                      styles.memberChip,
                      {
                        backgroundColor: theme.colors.primarySoft,
                        borderColor: theme.colors.primary,
                      },
                    ]}
                  >
                    <SaveraText variant="meta" tone="accent">
                      {u.display_name}
                    </SaveraText>
                    <X size={12} color={theme.colors.primary} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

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
            placeholder="Find people by name or @username..."
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="none"
            style={[
              styles.searchInput,
              { color: theme.colors.textPrimary, fontFamily: theme.typography.body },
            ]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")}>
              <X size={16} color={theme.colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.bodyPad}>
          <LoadingState message="Searching contacts..." />
        </View>
      ) : (
        <FlatList
          data={users ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              icon={<UserPlus size={24} color={theme.colors.primary} />}
              title={
                searchQuery.trim()
                  ? "No matching SAVERA members"
                  : "Find someone privately"
              }
              description={
                searchQuery.trim()
                  ? "Check the spelling or ask your friend to register their SAVERA handle."
                  : "Type a friend's name or @username above to start a private 1:1 chat or invited group."
              }
            />
          }
          renderItem={({ item }) => {
            const isSelected = selectedIds.has(item.id);
            return (
              <Pressable
                onPress={() => {
                  if (mode === "direct") {
                    void handleStartDirect(item);
                  } else {
                    handleToggleUser(item);
                  }
                }}
              >
                <GlassCard style={styles.userRow}>
                  <Avatar
                    name={item.display_name}
                    uri={resolveMediaUrl(item.avatar_url)}
                    size={46}
                    status={toOnlineStatus(item.online_status)}
                    showStatusDot
                  />
                  <View style={styles.userInfo}>
                    <SaveraText variant="bodySemi" numberOfLines={1}>
                      {item.display_name}
                    </SaveraText>
                    <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                      {`@${item.username} • ${item.country}`}
                    </SaveraText>
                    <View style={{ marginTop: 4 }}>
                      <LanguagePairBadge
                        nativeCode={item.native_language}
                        targetCode={item.preferred_translation_language}
                      />
                    </View>
                  </View>

                  {mode === "group" ? (
                    <View
                      style={[
                        styles.checkCircle,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.primary
                            : theme.colors.surfaceMuted,
                          borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                        },
                      ]}
                    >
                      {isSelected ? <Check size={14} color="#FFFFFF" /> : null}
                    </View>
                  ) : null}
                </GlassCard>
              </Pressable>
            );
          }}
        />
      )}

      {mode === "group" ? (
        <View
          style={[
            styles.groupFooter,
            { backgroundColor: theme.colors.background, borderTopColor: theme.colors.border },
          ]}
        >
          <SaveraButton
            label={`Create Private Group (${selectedUsers.length})`}
            onPress={() => {
              void handleCreateGroup();
            }}
            loading={createGroup.isPending}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bodyPad: {
    paddingHorizontal: 20,
    gap: 12,
    paddingBottom: 8,
  },
  segmentWrap: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
  },
  groupBox: { gap: 8 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  memberChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  listContent: { padding: 20, paddingTop: 8, gap: 10 },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  userInfo: { flex: 1 },
  checkCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  groupFooter: {
    padding: 16,
    borderTopWidth: 1,
  },
});
