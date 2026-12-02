import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import {
  Activity,
  ArrowRight,
  Bell,
  Languages,
  MailWarning,
  MessageCircle,
  Phone,
  PhoneMissed,
  Users,
  Video,
} from "lucide-react-native";
import React, { useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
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
import { getLanguageDisplay } from "@/constants/languages";
import {
  useHomeSummaryQuery,
  useMeQuery,
  useUpdateProfileMutation,
} from "@/hooks/useSaveraQueries";
import { useAuthStore } from "@/store/authStore";
import { useNetworkStore } from "@/store/networkStore";
import { useSaveraTheme } from "@/theme";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomeScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isOffline = useNetworkStore((s) => s.isOffline);
  const checkNow = useNetworkStore((s) => s.checkNow);

  useMeQuery();
  const updateProfile = useUpdateProfileMutation();
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const {
    data: summary,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useHomeSummaryQuery();

  const spokenDisplay = getLanguageDisplay(user?.native_language ?? "en");
  const targetDisplay = getLanguageDisplay(user?.preferred_translation_language ?? "id");

  const handleRefresh = async () => {
    await checkNow();
    await refetch();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Top Personalized Greeting + User Profile Pill */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <SaveraText variant="caption" tone="secondary">
              {getGreeting()}
            </SaveraText>
            <SaveraText variant="h1" numberOfLines={1}>
              {user?.display_name ?? "SAVERA Member"}
            </SaveraText>
            {user ? (
              <Pressable
                onPress={() => setShowLanguageModal(true)}
                style={styles.pairWrap}
                accessibilityLabel="Change your spoken and translation languages"
              >
                <LanguagePairBadge
                  nativeCode={user.native_language}
                  targetCode={user.preferred_translation_language}
                />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => router.push("/(tabs)/profile")}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
          >
            <Avatar
              name={user?.display_name ?? "S"}
              uri={user?.avatar_url}
              size={52}
              status={user?.online_status ?? "online"}
              showStatusDot
            />
          </Pressable>
        </View>

        {/* Email verification prompt when needed */}
        {user && !user.is_email_verified ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/(auth)/verify-email",
                params: { email: user.email },
              })
            }
            style={[
              styles.verifyBanner,
              {
                backgroundColor: "rgba(255, 120, 107, 0.12)",
                borderColor: theme.colors.coral,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <MailWarning size={18} color={theme.colors.coral} />
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi" tone="coral">
                Verify your email address
              </SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Tap to confirm {user.email}
              </SaveraText>
            </View>
            <ArrowRight size={16} color={theme.colors.coral} />
          </Pressable>
        ) : null}

        {/* Prominent SAVERA Flagship Feature Card */}
        <LinearGradient
          colors={theme.gradients.heroDark}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroCard, { borderRadius: theme.radii.xl }]}
        >
          <View style={styles.heroTopRow}>
            <View style={styles.heroPill}>
              <SaveraText variant="meta" tone="mint">
                SAVERA LIVE BRIDGE
              </SaveraText>
            </View>
            <AnimatedWaveform active barCount={6} height={20} />
          </View>

          <SaveraText variant="h1" tone="onMidnight" style={styles.heroHeadline}>
            Your world has no language barriers.
          </SaveraText>
          <SaveraText variant="body" style={styles.heroSubcopy}>
            Connect, talk and understand each other.
          </SaveraText>

          <SaveraButton
            label="Start a conversation"
            onPress={() => router.push("/(tabs)/chats")}
            rightIcon={<ArrowRight size={18} color="#FFFFFF" />}
          />
        </LinearGradient>

        {/* Interactive Language Pair Prompt */}
        {user ? (
          <Pressable
            onPress={() => setShowLanguageModal(true)}
            style={[
              styles.langSetupCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.lg,
              },
            ]}
            accessibilityLabel="Choose spoken and translation languages"
          >
            <View style={[styles.bentoIcon, { backgroundColor: theme.colors.primarySoft, marginBottom: 0 }]}>
              <Languages size={19} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <SaveraText variant="bodySemi">Your Translation Languages</SaveraText>
              <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                Speak: {spokenDisplay.name} • Translate to: {targetDisplay.name}
              </SaveraText>
            </View>
            <SaveraText variant="meta" tone="accent">
              CHANGE
            </SaveraText>
          </Pressable>
        ) : null}

        {/* Quick-Start Bento Controls */}
        <View style={styles.bentoRow}>
          <Pressable
            onPress={() => router.push("/(tabs)/calls")}
            style={[
              styles.bentoCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.lg,
              },
            ]}
          >
            <View style={[styles.bentoIcon, { backgroundColor: theme.colors.primarySoft }]}>
              <Phone size={20} color={theme.colors.primary} />
            </View>
            <SaveraText variant="bodySemi">Voice Call</SaveraText>
            <SaveraText variant="caption" tone="secondary">
              Quick-start audio
            </SaveraText>
          </Pressable>

          <Pressable
            onPress={() => router.push("/(tabs)/calls")}
            style={[
              styles.bentoCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.lg,
              },
            ]}
          >
            <View style={[styles.bentoIcon, { backgroundColor: "rgba(130, 230, 193, 0.18)" }]}>
              <Video size={20} color={theme.colors.mint} />
            </View>
            <SaveraText variant="bodySemi">Video Call</SaveraText>
            <SaveraText variant="caption" tone="secondary">
              Quick-start video
            </SaveraText>
          </Pressable>
        </View>

        {/* Missed Calls & Activity Summary */}
        <View style={styles.statsRow}>
          <Pressable
            onPress={() => router.push("/(tabs)/calls")}
            style={[
              styles.statChip,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <PhoneMissed size={16} color={theme.colors.coral} />
            <SaveraText variant="caption">
              Missed Calls:{" "}
              <SaveraText variant="bodySemi">{summary?.missed_calls_count ?? 0}</SaveraText>
            </SaveraText>
          </Pressable>

          <View
            style={[
              styles.statChip,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Bell size={16} color={theme.colors.lavender} />
            <SaveraText variant="caption">
              Alerts:{" "}
              <SaveraText variant="bodySemi">{summary?.unread_notifications_count ?? 0}</SaveraText>
            </SaveraText>
          </View>
        </View>

        {/* Conditional Network / Loading / Error / Data Sections */}
        {isOffline && !summary ? (
          <OfflineState onRetry={handleRefresh} />
        ) : isLoading ? (
          <LoadingState message="Loading your private workspace..." />
        ) : error ? (
          <ErrorState
            message={error instanceof Error ? error.message : "Could not load home overview."}
            onRetry={handleRefresh}
          />
        ) : (
          <>
            {/* Online Friends */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <SaveraText variant="h3">Online Friends</SaveraText>
                <Pressable onPress={() => router.push("/(tabs)/contacts")}>
                  <SaveraText variant="caption" tone="accent">
                    All Contacts ({summary?.total_contacts_count ?? 0})
                  </SaveraText>
                </Pressable>
              </View>
              {summary && summary.online_friends.length > 0 ? (
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={summary.online_friends}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={{ gap: 12 }}
                  renderItem={({ item }) => (
                    <Pressable onPress={() => router.push("/(tabs)/contacts")}>
                      <GlassCard style={styles.friendTile}>
                        <Avatar
                          name={item.display_name}
                          uri={item.avatar_url}
                          size={48}
                          status={item.online_status}
                          showStatusDot
                        />
                        <SaveraText variant="bodySemi" numberOfLines={1} style={styles.friendName}>
                          {item.display_name}
                        </SaveraText>
                        <SaveraText variant="meta" tone="accent">
                          {item.native_language.toUpperCase()}
                        </SaveraText>
                      </GlassCard>
                    </Pressable>
                  )}
                />
              ) : (
                <EmptyState
                  icon={<Users size={22} color={theme.colors.primary} />}
                  title="No friends online yet"
                  description="Add trusted contacts in Contacts to see who is available for translated calls."
                  actionLabel="Open Contacts"
                  onAction={() => router.push("/(tabs)/contacts")}
                />
              )}
            </View>

            {/* Recent Conversations */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <SaveraText variant="h3">Recent Conversations</SaveraText>
                <Pressable onPress={() => router.push("/(tabs)/chats")}>
                  <SaveraText variant="caption" tone="accent">
                    Open Chats
                  </SaveraText>
                </Pressable>
              </View>
              {summary && summary.recent_conversations.length > 0 ? (
                <View style={styles.listGap}>
                  {summary.recent_conversations.map((convo) => (
                    <Pressable
                      key={convo.id}
                      onPress={() => router.push(`/chat/${convo.id}` as Href)}
                    >
                      <GlassCard style={styles.listRow}>
                        <Avatar name={convo.title} uri={convo.avatar_url} size={44} />
                        <View style={{ flex: 1 }}>
                          <SaveraText variant="bodySemi" numberOfLines={1}>
                            {convo.title}
                          </SaveraText>
                          <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                            {convo.last_message_preview ?? "No messages yet"}
                          </SaveraText>
                        </View>
                      </GlassCard>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <EmptyState
                  icon={<MessageCircle size={22} color={theme.colors.primary} />}
                  title="No recent conversations"
                  description="Your private one-to-one and group chats will appear here once started."
                  actionLabel="Start Conversation"
                  onAction={() => router.push("/chat/new" as Href)}
                />
              )}
            </View>

            {/* Recent Calls */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <SaveraText variant="h3">Recent Calls</SaveraText>
                <Pressable onPress={() => router.push("/(tabs)/calls")}>
                  <SaveraText variant="caption" tone="accent">
                    Call History
                  </SaveraText>
                </Pressable>
              </View>
              {summary && summary.recent_calls.length > 0 ? (
                <View style={styles.listGap}>
                  {summary.recent_calls.map((call) => (
                    <Pressable
                      key={call.id}
                      onPress={() => router.push("/(tabs)/calls")}
                    >
                      <GlassCard style={styles.listRow}>
                        <Avatar name={call.peer_name} uri={call.peer_avatar_url} size={42} />
                        <View style={{ flex: 1 }}>
                          <SaveraText variant="bodySemi">{call.peer_name}</SaveraText>
                          <SaveraText variant="caption" tone="secondary">
                            {call.call_type.toUpperCase()} • {call.status}
                          </SaveraText>
                        </View>
                      </GlassCard>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <EmptyState
                  icon={<Phone size={22} color={theme.colors.mint} />}
                  title="No calls recorded"
                  description="Voice and video calls with live AI translation will appear here."
                />
              )}
            </View>

            {/* Recent Activity */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <SaveraText variant="h3">Recent Activity</SaveraText>
              </View>
              {summary && summary.recent_activity.length > 0 ? (
                <View style={styles.listGap}>
                  {summary.recent_activity.map((item) => (
                    <GlassCard key={item.id} style={styles.listRow}>
                      <Activity size={18} color={theme.colors.primary} />
                      <View style={{ flex: 1 }}>
                        <SaveraText variant="bodySemi">{item.title}</SaveraText>
                        <SaveraText variant="caption" tone="secondary">
                          {item.body}
                        </SaveraText>
                      </View>
                    </GlassCard>
                  ))}
                </View>
              ) : (
                <GlassCard style={styles.quietActivity}>
                  <Activity size={18} color={theme.colors.textSecondary} />
                  <SaveraText variant="caption" tone="secondary" style={{ flex: 1 }}>
                    All caught up. Friend invites, missed call notices, and security updates appear here.
                  </SaveraText>
                </GlassCard>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <LanguageSetupModal
        visible={showLanguageModal}
        title="Your Languages"
        subtitle="Tell SAVERA what language you speak and what language incoming speech & messages should translate to."
        initialSpoken={user?.native_language ?? "en"}
        initialTarget={user?.preferred_translation_language ?? "id"}
        busy={updateProfile.isPending}
        onConfirm={async ({ spokenLanguage, targetLanguage }) => {
          await updateProfile.mutateAsync({
            native_language: spokenLanguage,
            preferred_translation_language: targetLanguage,
          });
          setShowLanguageModal(false);
        }}
        onClose={() => setShowLanguageModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 32, gap: 18 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerLeft: { flex: 1, gap: 4 },
  pairWrap: { marginTop: 4 },
  verifyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  heroCard: {
    padding: 20,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroPill: {
    backgroundColor: "rgba(130, 230, 193, 0.14)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroHeadline: {
    marginTop: 4,
  },
  heroSubcopy: {
    color: "#D3D1EC",
    marginBottom: 4,
  },
  bentoRow: { flexDirection: "row", gap: 12 },
  langSetupCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  bentoCard: {
    flex: 1,
    padding: 16,
    borderWidth: 1,
    gap: 6,
  },
  bentoIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  statsRow: { flexDirection: "row", gap: 12 },
  statChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderWidth: 1,
  },
  section: { gap: 10 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  friendTile: {
    width: 112,
    alignItems: "center",
    padding: 14,
    gap: 6,
  },
  friendName: { marginTop: 4 },
  listGap: { gap: 10 },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
  quietActivity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
});
