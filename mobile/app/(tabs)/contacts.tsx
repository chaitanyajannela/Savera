import { type Href, useRouter } from "expo-router";
import {
  Bell,
  Check,
  MessageCircle,
  MoreVertical,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react-native";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { LanguageSetupModal } from "@/components/ui/LanguageSetupModal";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
} from "@/components/ui/ScreenState";
import {
  useCreateDirectConversationMutation,
  useUserSearchQuery,
} from "@/hooks/useMessagingQueries";
import {
  useBlockUserMutation,
  useContactsOverviewQuery,
  useInitiateCallMutation,
  useMarkNotificationsReadMutation,
  useNotificationsQuery,
  useRemoveContactMutation,
  useRespondFriendRequestMutation,
  useSendFriendRequestMutation,
  useUnblockUserMutation,
} from "@/hooks/useSocialAndCallQueries";
import { saveraCallController } from "@/services/callController";
import { contactsApi } from "@/services/contactsApi";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";
import type { FriendSummary, OnlineStatus, UserLookup } from "@/types/api";
import { triggerLightHaptic, triggerSelectionHaptic } from "@/utils/haptics";

function toOnlineStatus(status?: string | null): OnlineStatus {
  if (status === "online" || status === "away") return status;
  return "offline";
}

export default function ContactsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const currentUser = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isOffline = useNetworkStore((s) => s.isOffline);

  const [searchQuery, setSearchQuery] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [managingFriend, setManagingFriend] = useState<FriendSummary | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [callBusyUserId, setCallBusyUserId] = useState<string | null>(null);
  const [pendingCall, setPendingCall] = useState<{
    peer: FriendSummary | UserLookup;
    callType: "voice" | "video";
  } | null>(null);

  const {
    data: overview,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useContactsOverviewQuery();
  const { data: notificationsData, refetch: refetchNotifications } = useNotificationsQuery();
  const { data: searchResults, isFetching: isSearching } = useUserSearchQuery(searchQuery);

  const sendRequest = useSendFriendRequestMutation();
  const respondRequest = useRespondFriendRequestMutation();
  const removeContact = useRemoveContactMutation();
  const blockUser = useBlockUserMutation();
  const unblockUser = useUnblockUserMutation();
  const markNotificationsRead = useMarkNotificationsReadMutation();
  const createDirect = useCreateDirectConversationMutation();
  const initiateCall = useInitiateCallMutation();

  const friends = overview?.friends ?? [];
  const incomingRequests = overview?.incoming_requests ?? [];
  const outgoingRequests = overview?.outgoing_requests ?? [];
  const blockedUsers = overview?.blocked_users ?? [];
  const notifications = notificationsData?.items ?? [];
  const unreadNotifications = notifications.filter((n) => !n.is_read).length;

  const friendIds = useMemo(() => new Set(friends.map((f) => f.id)), [friends]);
  const incomingBySender = useMemo(
    () => new Map(incomingRequests.map((r) => [r.sender.id, r])),
    [incomingRequests]
  );
  const outgoingReceiverIds = useMemo(
    () => new Set(outgoingRequests.map((r) => r.receiver.id)),
    [outgoingRequests]
  );
  const blockedIds = useMemo(
    () => new Set(blockedUsers.map((b) => b.blocked_user_id)),
    [blockedUsers]
  );

  const filteredSearchUsers = useMemo(() => {
    if (!searchResults) return [];
    return searchResults.filter((u) => u.id !== currentUser?.id);
  }, [currentUser?.id, searchResults]);

  const handleStartDirectChat = async (peerId: string) => {
    triggerSelectionHaptic();
    try {
      const convo = await createDirect.mutateAsync(peerId);
      router.push(`/chat/${convo.id}` as Href);
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : "Could not open chat.");
    }
  };

  const handleStartCall = (peer: FriendSummary | UserLookup, callType: "voice" | "video") => {
    if (!currentUser || !accessToken || callBusyUserId) return;
    triggerLightHaptic();
    setPendingCall({ peer, callType });
  };

  const confirmStartCall = async (spokenLanguage: string, targetLanguage: string) => {
    if (!pendingCall || !currentUser || !accessToken || callBusyUserId) return;
    const { peer, callType } = pendingCall;
    setCallBusyUserId(peer.id);
    try {
      const created = await initiateCall.mutateAsync({
        callee_user_id: peer.id,
        call_type: callType,
        ai_translation_enabled: true,
        translation_mode: currentUser.preferences?.default_translation_mode ?? "voice_and_subtitles",
        spoken_language: spokenLanguage,
        target_language: targetLanguage,
      });
      await saveraCallController.initializeActiveSession(created, currentUser.id, accessToken);
      setPendingCall(null);
      router.push(`/call/${created.id}` as Href);
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : "Could not start call.");
    } finally {
      setCallBusyUserId(null);
    }
  };

  const handleSendFriendRequest = async (userId: string) => {
    triggerLightHaptic();
    try {
      await sendRequest.mutateAsync({ userId });
      setFeedbackBanner("Friend request sent.");
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : "Could not send friend request.");
    }
  };

  const handleReportAndBlock = async (friend: FriendSummary) => {
    try {
      await contactsApi.reportUser(friend.id, "other", "Reported from Contacts safety menu");
      await blockUser.mutateAsync({ userId: friend.id, reason: "Reported by user" });
      setManagingFriend(null);
      setFeedbackBanner(`${friend.display_name} reported and blocked.`);
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
              void refetchNotifications();
            }}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTitleGroup}>
            <SaveraText variant="h1">Contacts</SaveraText>
            <SaveraText variant="caption" tone="secondary">
              {friends.length} private {friends.length === 1 ? "contact" : "contacts"} • Direct connections only
            </SaveraText>
          </View>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setShowNotifications(true);
            }}
            style={[
              styles.bellButton,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
            accessibilityLabel="Notifications"
          >
            <Bell size={19} color={theme.colors.textPrimary} />
            {unreadNotifications > 0 ? (
              <View style={[styles.badgeCount, { backgroundColor: theme.colors.primary }]}>
                <SaveraText variant="meta" tone="onPrimary" style={{ fontSize: 10 }}>
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </SaveraText>
              </View>
            ) : null}
          </Pressable>
        </View>

        {feedbackBanner ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: theme.colors.primarySoft,
                borderColor: theme.colors.primary,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <SaveraText variant="caption" tone="accent" style={{ flex: 1 }}>
              {feedbackBanner}
            </SaveraText>
            <Pressable onPress={() => setFeedbackBanner(null)} hitSlop={8}>
              <X size={16} color={theme.colors.primary} />
            </Pressable>
          </View>
        ) : null}

        {/* Private Person Lookup */}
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
          <Search size={17} color={theme.colors.textSecondary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Find people by name or @username..."
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.searchInput, { color: theme.colors.textPrimary }]}
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
              <X size={16} color={theme.colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {searchQuery.trim().length > 0 ? (
          <View style={styles.section}>
            <SaveraText variant="meta" tone="secondary">
              SEARCH RESULTS
            </SaveraText>
            {isSearching ? (
              <View style={styles.inlineLoader}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <SaveraText variant="caption" tone="secondary">
                  Searching SAVERA directory...
                </SaveraText>
              </View>
            ) : filteredSearchUsers.length === 0 ? (
              <GlassCard style={styles.cardRow}>
                <SaveraText variant="caption" tone="secondary">
                  No users found matching "{searchQuery.trim()}".
                </SaveraText>
              </GlassCard>
            ) : (
              filteredSearchUsers.map((person) => {
                const isFriend = friendIds.has(person.id);
                const incoming = incomingBySender.get(person.id);
                const isOutgoing = outgoingReceiverIds.has(person.id);
                const isBlocked = blockedIds.has(person.id);
                return (
                  <GlassCard key={person.id} style={styles.cardRow}>
                    <Avatar
                      name={person.display_name}
                      uri={resolveMediaUrl(person.avatar_url)}
                      size={44}
                      status={toOnlineStatus(person.online_status)}
                      showStatusDot
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <SaveraText variant="bodySemi">{person.display_name}</SaveraText>
                      <SaveraText variant="caption" tone="secondary">
                        @{person.username} • {person.country}
                      </SaveraText>
                      <LanguagePairBadge
                        nativeCode={person.native_language}
                        targetCode={person.preferred_translation_language}
                      />
                    </View>
                    {isBlocked ? (
                      <SaveraText variant="meta" tone="coral">
                        BLOCKED
                      </SaveraText>
                    ) : isFriend ? (
                      <Pressable
                        onPress={() => void handleStartDirectChat(person.id)}
                        style={[styles.pillAction, { backgroundColor: theme.colors.primarySoft }]}
                      >
                        <MessageCircle size={15} color={theme.colors.primary} />
                        <SaveraText variant="meta" tone="accent">
                          CHAT
                        </SaveraText>
                      </Pressable>
                    ) : incoming ? (
                      <Pressable
                        onPress={() =>
                          respondRequest.mutate({ requestId: incoming.id, action: "accept" })
                        }
                        style={[styles.pillAction, { backgroundColor: theme.colors.mint }]}
                      >
                        <Check size={15} color="#0A131F" />
                        <SaveraText variant="meta" style={{ color: "#0A131F" }}>
                          ACCEPT
                        </SaveraText>
                      </Pressable>
                    ) : isOutgoing ? (
                      <View style={[styles.pillAction, { backgroundColor: theme.colors.surfaceMuted }]}>
                        <SaveraText variant="meta" tone="secondary">
                          REQUESTED
                        </SaveraText>
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => void handleSendFriendRequest(person.id)}
                        style={[styles.pillAction, { backgroundColor: theme.colors.primary }]}
                      >
                        <UserPlus size={15} color="#FFFFFF" />
                        <SaveraText variant="meta" tone="onPrimary">
                          ADD
                        </SaveraText>
                      </Pressable>
                    )}
                  </GlassCard>
                );
              })
            )}
          </View>
        ) : null}

        {isOffline && !overview ? (
          <OfflineState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingState message="Loading contacts & requests..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load contacts."}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            {incomingRequests.length > 0 ? (
              <View style={styles.section}>
                <SaveraText variant="meta" tone="accent">
                  INCOMING FRIEND REQUESTS ({incomingRequests.length})
                </SaveraText>
                {incomingRequests.map((req) => (
                  <GlassCard key={req.id} style={styles.requestCard}>
                    <View style={styles.cardTop}>
                      <Avatar
                        name={req.sender.display_name}
                        uri={resolveMediaUrl(req.sender.avatar_url)}
                        size={44}
                        status={toOnlineStatus(req.sender.online_status)}
                        showStatusDot
                      />
                      <View style={{ flex: 1, gap: 3 }}>
                        <SaveraText variant="bodySemi">{req.sender.display_name}</SaveraText>
                        <SaveraText variant="caption" tone="secondary">
                          @{req.sender.username} • {req.sender.country}
                        </SaveraText>
                        {req.note ? (
                          <SaveraText variant="caption" tone="primary">
                            "{req.note}"
                          </SaveraText>
                        ) : null}
                        <LanguagePairBadge
                          nativeCode={req.sender.native_language}
                          targetCode={req.sender.preferred_translation_language}
                        />
                      </View>
                    </View>
                    <View style={styles.requestActions}>
                      <Pressable
                        onPress={() =>
                          respondRequest.mutate({ requestId: req.id, action: "accept" })
                        }
                        style={[styles.reqBtn, { backgroundColor: theme.colors.mint }]}
                      >
                        <Check size={16} color="#0A131F" />
                        <SaveraText variant="bodySemi" style={{ color: "#0A131F" }}>
                          Accept
                        </SaveraText>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          respondRequest.mutate({ requestId: req.id, action: "reject" })
                        }
                        style={[
                          styles.reqBtn,
                          {
                            backgroundColor: theme.colors.surfaceMuted,
                            borderWidth: 1,
                            borderColor: theme.colors.border,
                          },
                        ]}
                      >
                        <X size={16} color={theme.colors.textSecondary} />
                        <SaveraText variant="bodySemi" tone="secondary">
                          Decline
                        </SaveraText>
                      </Pressable>
                    </View>
                  </GlassCard>
                ))}
              </View>
            ) : null}

            {outgoingRequests.length > 0 ? (
              <View style={styles.section}>
                <SaveraText variant="meta" tone="secondary">
                  SENT REQUESTS ({outgoingRequests.length})
                </SaveraText>
                {outgoingRequests.map((req) => (
                  <GlassCard key={req.id} style={styles.cardRow}>
                    <Avatar
                      name={req.receiver.display_name}
                      uri={resolveMediaUrl(req.receiver.avatar_url)}
                      size={42}
                    />
                    <View style={{ flex: 1 }}>
                      <SaveraText variant="bodySemi">{req.receiver.display_name}</SaveraText>
                      <SaveraText variant="caption" tone="secondary">
                        @{req.receiver.username} • Pending approval
                      </SaveraText>
                    </View>
                    <Pressable
                      onPress={() =>
                        respondRequest.mutate({ requestId: req.id, action: "cancel" })
                      }
                      style={[
                        styles.pillAction,
                        {
                          backgroundColor: theme.colors.surfaceMuted,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <SaveraText variant="meta" tone="secondary">
                        CANCEL
                      </SaveraText>
                    </Pressable>
                  </GlassCard>
                ))}
              </View>
            ) : null}

            <View style={styles.section}>
              <SaveraText variant="meta" tone="secondary">
                FRIENDS ({friends.length})
              </SaveraText>
              {friends.length === 0 ? (
                <EmptyState
                  icon={<Users size={24} color={theme.colors.primary} />}
                  title="No contacts yet"
                  description="Search for people above by name or @username to send a private friend request."
                />
              ) : (
                friends.map((friend) => (
                  <GlassCard key={friend.id} style={styles.cardRow}>
                    <Avatar
                      name={friend.display_name}
                      uri={resolveMediaUrl(friend.avatar_url)}
                      size={48}
                      status={toOnlineStatus(friend.online_status)}
                      showStatusDot
                    />
                    <View style={{ flex: 1, gap: 4 }}>
                      <SaveraText variant="bodySemi" numberOfLines={1}>
                        {friend.display_name}
                      </SaveraText>
                      <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                        @{friend.username}
                      </SaveraText>
                      <LanguagePairBadge
                        nativeCode={friend.native_language}
                        targetCode={friend.preferred_translation_language}
                      />
                    </View>
                    <View style={styles.friendActions}>
                      <Pressable
                        onPress={() => void handleStartDirectChat(friend.id)}
                        style={[styles.iconBtn, { backgroundColor: theme.colors.surfaceMuted }]}
                        accessibilityLabel={`Chat with ${friend.display_name}`}
                      >
                        <MessageCircle size={17} color={theme.colors.textPrimary} />
                      </Pressable>
                      <Pressable
                        onPress={() => void handleStartCall(friend, "voice")}
                        disabled={callBusyUserId === friend.id}
                        style={[styles.iconBtn, { backgroundColor: "rgba(130, 230, 193, 0.16)" }]}
                        accessibilityLabel={`Voice call ${friend.display_name}`}
                      >
                        <Phone size={17} color={theme.colors.mint} />
                      </Pressable>
                      <Pressable
                        onPress={() => void handleStartCall(friend, "video")}
                        disabled={callBusyUserId === friend.id}
                        style={[styles.iconBtn, { backgroundColor: theme.colors.primarySoft }]}
                        accessibilityLabel={`Video call ${friend.display_name}`}
                      >
                        <Video size={17} color={theme.colors.primary} />
                      </Pressable>
                      <Pressable
                        onPress={() => setManagingFriend(friend)}
                        hitSlop={6}
                        accessibilityLabel={`More options for ${friend.display_name}`}
                      >
                        <MoreVertical size={17} color={theme.colors.textSecondary} />
                      </Pressable>
                    </View>
                  </GlassCard>
                ))
              )}
            </View>

            {blockedUsers.length > 0 ? (
              <View style={styles.section}>
                <SaveraText variant="meta" tone="secondary">
                  BLOCKED ({blockedUsers.length})
                </SaveraText>
                {blockedUsers.map((entry) => (
                  <GlassCard key={entry.id} style={styles.cardRow}>
                    <Avatar
                      name={entry.display_name}
                      uri={resolveMediaUrl(entry.avatar_url)}
                      size={40}
                    />
                    <View style={{ flex: 1 }}>
                      <SaveraText variant="bodySemi">{entry.display_name}</SaveraText>
                      <SaveraText variant="caption" tone="secondary">
                        @{entry.username}
                      </SaveraText>
                    </View>
                    <Pressable
                      onPress={() => unblockUser.mutate(entry.blocked_user_id)}
                      style={[
                        styles.pillAction,
                        {
                          backgroundColor: theme.colors.surfaceMuted,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <ShieldCheck size={14} color={theme.colors.mint} />
                      <SaveraText variant="meta" tone="mint">
                        UNBLOCK
                      </SaveraText>
                    </Pressable>
                  </GlassCard>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Notifications Modal */}
      <Modal
        visible={showNotifications}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNotifications(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.lg,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <SaveraText variant="h2">Notifications</SaveraText>
              <View style={styles.modalHeaderRight}>
                {unreadNotifications > 0 ? (
                  <Pressable onPress={() => markNotificationsRead.mutate(undefined)}>
                    <SaveraText variant="meta" tone="accent">
                      MARK ALL READ
                    </SaveraText>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setShowNotifications(false)} hitSlop={8}>
                  <X size={20} color={theme.colors.textSecondary} />
                </Pressable>
              </View>
            </View>
            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 10 }}>
              {notifications.length === 0 ? (
                <SaveraText variant="caption" tone="secondary" style={{ paddingVertical: 18 }}>
                  No notifications yet. Friend requests and missed calls appear here.
                </SaveraText>
              ) : (
                notifications.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      if (!item.is_read) {
                        markNotificationsRead.mutate(item.id);
                      }
                    }}
                    style={[
                      styles.notifItem,
                      {
                        backgroundColor: item.is_read
                          ? theme.colors.surfaceMuted
                          : theme.colors.primarySoft,
                        borderColor: item.is_read ? theme.colors.border : theme.colors.primary,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <SaveraText variant="bodySemi">{item.title}</SaveraText>
                      <SaveraText variant="caption" tone="secondary">
                        {item.body}
                      </SaveraText>
                    </View>
                    {!item.is_read ? (
                      <View style={[styles.unreadDot, { backgroundColor: theme.colors.primary }]} />
                    ) : null}
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Friend Safety Action Sheet */}
      <Modal
        visible={managingFriend !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setManagingFriend(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.lg,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <SaveraText variant="h3">{managingFriend?.display_name ?? "Contact"}</SaveraText>
              <Pressable onPress={() => setManagingFriend(null)} hitSlop={8}>
                <X size={19} color={theme.colors.textSecondary} />
              </Pressable>
            </View>
            {managingFriend ? (
              <View style={{ gap: 10 }}>
                <SaveraButton
                  label="Remove from Contacts"
                  variant="secondary"
                  leftIcon={<Trash2 size={16} color={theme.colors.textPrimary} />}
                  onPress={async () => {
                    await removeContact.mutateAsync(managingFriend.id);
                    setManagingFriend(null);
                  }}
                />
                <SaveraButton
                  label="Block User"
                  variant="danger"
                  leftIcon={<ShieldAlert size={16} color="#FFFFFF" />}
                  onPress={async () => {
                    await blockUser.mutateAsync({ userId: managingFriend.id });
                    setManagingFriend(null);
                  }}
                />
                <Pressable
                  onPress={() => void handleReportAndBlock(managingFriend)}
                  style={styles.reportLink}
                >
                  <SaveraText variant="caption" tone="coral">
                    Report & Block User
                  </SaveraText>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      <LanguageSetupModal
        visible={pendingCall !== null}
        title={pendingCall?.callType === "video" ? "Video Call Languages" : "Voice Call Languages"}
        subtitle={`Choose the language you speak and the language to translate ${pendingCall?.peer.display_name ?? "your contact"}'s voice into.`}
        spokenQuestion="1. What language will you speak?"
        targetQuestion="2. Translate what you hear & read into:"
        initialSpoken={currentUser?.native_language ?? "en"}
        initialTarget={currentUser?.native_language ?? "en"}
        confirmLabel={pendingCall?.callType === "video" ? "Start Video Call" : "Start Voice Call"}
        busy={Boolean(callBusyUserId)}
        onConfirm={({ spokenLanguage, targetLanguage }) =>
          confirmStartCall(spokenLanguage, targetLanguage)
        }
        onClose={() => setPendingCall(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { padding: 20, gap: 14, paddingBottom: 32 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  headerTitleGroup: { flex: 1, gap: 4 },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCount: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 15 },
  inlineLoader: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  section: { gap: 10 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  requestCard: { gap: 12, padding: 14 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  requestActions: { flexDirection: "row", gap: 10 },
  reqBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 40,
    borderRadius: 12,
  },
  pillAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  friendActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(6, 8, 16, 0.72)",
    justifyContent: "flex-end",
    padding: 16,
  },
  modalSheet: {
    borderWidth: 1,
    padding: 18,
    gap: 14,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalHeaderRight: { flexDirection: "row", alignItems: "center", gap: 14 },
  notifItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  reportLink: { alignSelf: "center", paddingVertical: 8 },
});
