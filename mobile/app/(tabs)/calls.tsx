import { type Href, useRouter } from "expo-router";
import {
  Phone,
  PhoneCall,
  PhoneMissed,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Video,
} from "lucide-react-native";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { LanguageSetupModal } from "@/components/ui/LanguageSetupModal";
import { SaveraText } from "@/components/ui/SaveraText";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineState,
} from "@/components/ui/ScreenState";
import { TRANSLATION_MODE_DETAILS } from "@/constants/languages";
import {
  useCallsHistoryQuery,
  useContactsOverviewQuery,
  useInitiateCallMutation,
} from "@/hooks/useSocialAndCallQueries";
import { saveraCallController } from "@/services/callController";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";
import type { CallDetail, OnlineStatus } from "@/types/api";
import { triggerLightHaptic, triggerSelectionHaptic } from "@/utils/haptics";

function toOnlineStatus(status?: string | null): OnlineStatus {
  if (status === "online" || status === "away") return status;
  return "offline";
}

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function CallsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isOffline = useNetworkStore((s) => s.isOffline);

  const [filter, setFilter] = useState<"all" | "missed">("all");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busyPeerId, setBusyPeerId] = useState<string | null>(null);
  const [pendingCall, setPendingCall] = useState<{
    peerUserId: string;
    callType: "voice" | "video";
  } | null>(null);

  const { data: callsData, isLoading, isRefetching, error, refetch } = useCallsHistoryQuery();
  const { data: contactsOverview } = useContactsOverviewQuery();
  const initiateCall = useInitiateCallMutation();

  const friends = contactsOverview?.friends ?? [];

  const activeModeInfo = useMemo(() => {
    const mode = user?.preferences?.default_translation_mode ?? "voice_and_subtitles";
    return TRANSLATION_MODE_DETAILS.find((m) => m.mode === mode) ?? TRANSLATION_MODE_DETAILS[1];
  }, [user?.preferences?.default_translation_mode]);

  const items = useMemo(() => {
    const raw = callsData?.items ?? [];
    if (filter === "missed") {
      return raw.filter((c) => c.status === "missed" || c.status === "rejected");
    }
    return raw;
  }, [callsData?.items, filter]);

  const handleStartCall = (peerUserId: string, callType: "voice" | "video") => {
    if (!user || !accessToken || busyPeerId) return;
    triggerLightHaptic();
    setPendingCall({ peerUserId, callType });
  };

  const confirmStartCall = async (spokenLanguage: string, targetLanguage: string) => {
    if (!pendingCall || !user || !accessToken || busyPeerId) return;
    const { peerUserId, callType } = pendingCall;
    setBusyPeerId(peerUserId);
    setErrorBanner(null);
    try {
      const created = await initiateCall.mutateAsync({
        callee_user_id: peerUserId,
        call_type: callType,
        ai_translation_enabled: true,
        translation_mode: user.preferences?.default_translation_mode ?? "voice_and_subtitles",
        spoken_language: spokenLanguage,
        target_language: targetLanguage,
      });
      await saveraCallController.initializeActiveSession(created, user.id, accessToken);
      setPendingCall(null);
      router.push(`/call/${created.id}` as Href);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not place call.");
    } finally {
      setBusyPeerId(null);
    }
  };

  const renderCallRow = ({ item }: { item: CallDetail }) => {
    const peer = item.peer;
    const peerName = peer?.display_name ?? "SAVERA Contact";
    const peerId = peer?.id;
    const meParticipant = item.participants.find((p) => p.user_id === user?.id);
    const isMissed = item.status === "missed" || item.status === "rejected";

    return (
      <GlassCard style={styles.row}>
        <Avatar
          name={peerName}
          uri={resolveMediaUrl(peer?.avatar_url)}
          size={46}
          status={toOnlineStatus(peer?.online_status)}
          showStatusDot={Boolean(peer)}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={styles.rowTitleLine}>
            <SaveraText variant="bodySemi" numberOfLines={1} style={{ flex: 1 }}>
              {peerName}
            </SaveraText>
            {item.ai_translation_enabled ? (
              <View style={[styles.aiMiniChip, { backgroundColor: theme.colors.primarySoft }]}>
                <Sparkles size={11} color={theme.colors.primary} />
                <SaveraText variant="meta" tone="accent" style={{ fontSize: 10 }}>
                  AI
                </SaveraText>
              </View>
            ) : null}
          </View>

          <View style={styles.rowMetaLine}>
            {isMissed ? (
              <PhoneMissed size={13} color={theme.colors.coral} />
            ) : item.call_type === "video" ? (
              <Video size={13} color={theme.colors.primary} />
            ) : (
              <PhoneCall size={13} color={theme.colors.mint} />
            )}
            <SaveraText variant="caption" tone={isMissed ? "coral" : "secondary"}>
              {item.call_type === "video" ? "Video" : "Voice"} • {item.status}
              {item.duration_seconds ? ` • ${formatDuration(item.duration_seconds)}` : ""}
            </SaveraText>
          </View>

          {meParticipant?.avg_e2e_latency_ms ? (
            <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
              AVG TRANSLATION LATENCY: {Math.round(meParticipant.avg_e2e_latency_ms)} MS
            </SaveraText>
          ) : null}
        </View>

        {peerId ? (
          <View style={styles.redialActions}>
            <Pressable
              onPress={() => void handleStartCall(peerId, "voice")}
              disabled={busyPeerId === peerId}
              style={[styles.iconBtn, { backgroundColor: "rgba(130, 230, 193, 0.16)" }]}
              accessibilityLabel={`Voice redial ${peerName}`}
            >
              <Phone size={16} color={theme.colors.mint} />
            </Pressable>
            <Pressable
              onPress={() => void handleStartCall(peerId, "video")}
              disabled={busyPeerId === peerId}
              style={[styles.iconBtn, { backgroundColor: theme.colors.primarySoft }]}
              accessibilityLabel={`Video redial ${peerName}`}
            >
              <Video size={16} color={theme.colors.primary} />
            </Pressable>
          </View>
        ) : null}
      </GlassCard>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <SaveraText variant="h1">Calls</SaveraText>
          <SaveraText variant="caption" tone="secondary">
            1:1 WebRTC Voice & Video with directional AI translation
          </SaveraText>
        </View>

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

        {friends.length > 0 ? (
          <View style={styles.quickCallSection}>
            <SaveraText variant="meta" tone="secondary">
              QUICK CALL CONTACTS
            </SaveraText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickStrip}>
              {friends.map((friend) => (
                <GlassCard key={friend.id} style={styles.quickCard}>
                  <View style={styles.quickTop}>
                    <Avatar
                      name={friend.display_name}
                      uri={resolveMediaUrl(friend.avatar_url)}
                      size={38}
                      status={toOnlineStatus(friend.online_status)}
                      showStatusDot
                    />
                    <View style={{ flex: 1, minWidth: 96 }}>
                      <SaveraText variant="bodySemi" numberOfLines={1}>
                        {friend.display_name}
                      </SaveraText>
                      <LanguagePairBadge
                        nativeCode={friend.native_language}
                        targetCode={friend.preferred_translation_language}
                      />
                    </View>
                  </View>
                  <View style={styles.quickBtnRow}>
                    <Pressable
                      onPress={() => void handleStartCall(friend.id, "voice")}
                      disabled={busyPeerId === friend.id}
                      style={[styles.quickAction, { backgroundColor: "rgba(130, 230, 193, 0.16)" }]}
                    >
                      <Phone size={14} color={theme.colors.mint} />
                      <SaveraText variant="meta" tone="mint">
                        VOICE
                      </SaveraText>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleStartCall(friend.id, "video")}
                      disabled={busyPeerId === friend.id}
                      style={[styles.quickAction, { backgroundColor: theme.colors.primarySoft }]}
                    >
                      <Video size={14} color={theme.colors.primary} />
                      <SaveraText variant="meta" tone="accent">
                        VIDEO
                      </SaveraText>
                    </Pressable>
                  </View>
                </GlassCard>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {errorBanner ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: "rgba(255, 107, 107, 0.14)", borderColor: theme.colors.coral },
            ]}
          >
            <SaveraText variant="caption" tone="coral">
              {errorBanner}
            </SaveraText>
          </View>
        ) : null}

        <View style={styles.filterRow}>
          {(["all", "missed"] as const).map((tab) => {
            const selected = filter === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => {
                  triggerSelectionHaptic();
                  setFilter(tab);
                }}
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

        {isOffline && !callsData ? (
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
                description="Start a live EN ⇄ ID voice or video call from your Quick Call Contacts above or directly inside any chat."
                actionLabel="Browse Contacts"
                onAction={() => router.push("/(tabs)/contacts")}
              />
            }
            ListFooterComponent={
              <View style={styles.privacyFooter}>
                <Shield size={13} color={theme.colors.textSecondary} />
                <SaveraText variant="caption" tone="secondary">
                  Calls are never recorded by default • Audio buffers remain ephemeral
                </SaveraText>
              </View>
            }
            renderItem={renderCallRow}
          />
        )}
      </View>

      <LanguageSetupModal
        visible={pendingCall !== null}
        title={pendingCall?.callType === "video" ? "Video Call Languages" : "Voice Call Languages"}
        subtitle="Confirm what language you will speak and what language incoming speech & subtitles should translate to."
        spokenQuestion="1. What language will you speak on this call?"
        targetQuestion="2. Translate what you hear & read into:"
        initialSpoken={user?.native_language ?? "en"}
        initialTarget={user?.native_language ?? "en"}
        confirmLabel={pendingCall?.callType === "video" ? "Start Video Call" : "Start Voice Call"}
        busy={Boolean(busyPeerId)}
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
  container: { flex: 1, padding: 20, gap: 12 },
  header: { gap: 4 },
  modeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  quickCallSection: { gap: 8 },
  quickStrip: { gap: 10 },
  quickCard: { padding: 12, gap: 10, minWidth: 210 },
  quickTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  quickBtnRow: { flexDirection: "row", gap: 8 },
  quickAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 7,
    borderRadius: 10,
  },
  errorBanner: { padding: 10, borderRadius: 10, borderWidth: 1 },
  filterRow: { flexDirection: "row", gap: 10 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  listContent: { gap: 10, paddingBottom: 28 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowMetaLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  aiMiniChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  redialActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  privacyFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 12,
  },
});
