import { LinearGradient } from "expo-linear-gradient";
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowLeft,
  Languages,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Shield,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { VideoStreamView } from "@/components/call/VideoStreamView";
import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { LanguageSetupModal } from "@/components/ui/LanguageSetupModal";
import { SaveraText } from "@/components/ui/SaveraText";
import { TRANSLATION_MODE_DETAILS } from "@/constants/languages";
import { useCallDetailQuery } from "@/hooks/useSocialAndCallQueries";
import { saveraCallController } from "@/services/callController";
import { callingApi } from "@/services/callingApi";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useCallStore } from "@/store/callStore";
import { useSaveraTheme } from "@/theme";
import type { LiveSubtitleEntry, TranslationMode } from "@/types/api";
import { triggerLightHaptic, triggerSelectionHaptic } from "@/utils/haptics";

type StreamBundle = Parameters<Parameters<typeof saveraCallController.subscribeStreams>[0]>[0];

function parseUtcTimestampMs(value: string): number {
  const normalized =
    value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const SHORT_MODE_LABELS: Record<TranslationMode, { tag: string; label: string }> = {
  voice_translation: { tag: "MODE A", label: "Voice Only" },
  voice_and_subtitles: { tag: "MODE B", label: "Voice + Subs" },
  original_and_subtitles: { tag: "MODE C", label: "Orig + Subs" },
};

export default function ActiveCallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const callId = typeof id === "string" ? id : "";
  const theme = useSaveraTheme();
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);

  const currentUser = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const { data: fetchedCall } = useCallDetailQuery(callId || undefined);

  const activeCall = useCallStore((s) => s.activeCall);
  const isMuted = useCallStore((s) => s.isMuted);
  const isSpeakerOn = useCallStore((s) => s.isSpeakerOn);
  const isVideoEnabled = useCallStore((s) => s.isVideoEnabled);
  const isFrontCamera = useCallStore((s) => s.isFrontCamera);
  const connectionQuality = useCallStore((s) => s.connectionQuality);
  const aiTranslationEnabled = useCallStore((s) => s.aiTranslationEnabled);
  const myTranslationMode = useCallStore((s) => s.myTranslationMode);
  const showOriginalSubtitles = useCallStore((s) => s.showOriginalSubtitles);
  const isSpeakingAi = useCallStore((s) => s.isSpeakingAi);
  const liveSubtitles = useCallStore((s) => s.liveSubtitles);
  const latestLatency = useCallStore((s) => s.latestLatency);
  const fallbackNotice = useCallStore((s) => s.fallbackNotice);
  const callWarning = useCallStore((s) => s.callWarning);
  const setShowOriginalSubtitles = useCallStore((s) => s.setShowOriginalSubtitles);

  const [streams, setStreams] = useState<StreamBundle>({ local: null, remote: null });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [showLangSetup, setShowLangSetup] = useState(false);
  const wasActiveRef = useRef(false);

  const displayCall = activeCall ?? fetchedCall ?? null;

  useEffect(() => {
    const unsubscribe = saveraCallController.subscribeStreams((bundle) => {
      setStreams(bundle);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (activeCall) {
      wasActiveRef.current = true;
      return;
    }
    if (wasActiveRef.current && !ending) {
      saveraCallController.cleanup();
      router.replace("/(tabs)/calls" as Href);
    }
  }, [activeCall, ending, router]);

  useEffect(() => {
    if (!fetchedCall || !currentUser || !accessToken) return;
    if (
      fetchedCall.status === "ended" ||
      fetchedCall.status === "rejected" ||
      fetchedCall.status === "missed" ||
      fetchedCall.status === "failed"
    ) {
      saveraCallController.cleanup();
      router.replace("/(tabs)/calls" as Href);
      return;
    }
    if (
      !activeCall &&
      (fetchedCall.status === "ringing" || fetchedCall.status === "active")
    ) {
      void saveraCallController.initializeActiveSession(
        fetchedCall,
        currentUser.id,
        accessToken
      );
    }
  }, [accessToken, activeCall, currentUser, fetchedCall, router]);

  useEffect(() => {
    const startTs = displayCall?.answered_at
      ? parseUtcTimestampMs(displayCall.answered_at)
      : Date.now();
    const tick = () => {
      const diff = Math.max(0, Math.floor((Date.now() - startTs) / 1000));
      setElapsedSeconds(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [displayCall?.answered_at]);

  useEffect(() => {
    if (liveSubtitles.length > 0) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [liveSubtitles.length]);

  const peer = displayCall?.peer ?? null;
  const peerName = peer?.display_name ?? "SAVERA Contact";
  const isVideoCall = displayCall?.call_type === "video";
  const myParticipant = displayCall?.participants.find((p) => p.user_id === currentUser?.id);
  const mySpokenLang = myParticipant?.spoken_language ?? currentUser?.native_language ?? "en";
  const myListenLang = myParticipant?.target_language ?? currentUser?.native_language ?? "en";

  const qualityColor = useMemo(() => {
    if (connectionQuality === "excellent") return theme.colors.mint;
    if (connectionQuality === "poor") return theme.colors.coral;
    return theme.colors.lavender;
  }, [connectionQuality, theme.colors.coral, theme.colors.lavender, theme.colors.mint]);

  const handleLeaveBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/calls" as Href);
    }
  };

  const handleEndCall = async () => {
    if (ending) return;
    setEnding(true);
    triggerLightHaptic();
    try {
      if (callId) {
        await callingApi.endCall(callId);
      }
    } catch {
      // Tear down local media & AI buffers even if the peer already hung up.
    } finally {
      saveraCallController.cleanup();
      useCallStore.getState().clearActiveCall();
      setEnding(false);
      router.replace("/(tabs)/calls" as Href);
    }
  };

  const handleToggleTranslation = async () => {
    triggerSelectionHaptic();
    await saveraCallController.setTranslationPreferences({
      aiTranslationEnabled: !aiTranslationEnabled,
    });
  };

  const handleSelectMode = async (mode: TranslationMode) => {
    triggerSelectionHaptic();
    await saveraCallController.setTranslationPreferences({
      translationMode: mode,
      aiTranslationEnabled: true,
    });
  };

  const handleReplay = async (entry: LiveSubtitleEntry) => {
    if (!callId || replayingId === entry.utterance_id) return;
    setReplayingId(entry.utterance_id);
    triggerLightHaptic();
    try {
      const res = await callingApi.replaySubtitle(
        callId,
        entry.translated_text,
        entry.target_language
      );
      saveraCallController.enqueueAudio(res.audio_base64);
    } catch {
      // Non-blocking: subtitle text stays visible even if replay TTS errors.
    } finally {
      setReplayingId(null);
    }
  };

  const showSubtitlesPane =
    aiTranslationEnabled &&
    (myTranslationMode === "voice_and_subtitles" ||
      myTranslationMode === "original_and_subtitles");

  return (
    <LinearGradient
      colors={["#090C18", "#12172D", "#0A0E1C"]}
      style={styles.gradientRoot}
    >
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        {/* Top Call Header */}
        <View style={styles.topBar}>
          <Pressable
            onPress={handleLeaveBack}
            style={styles.topIconBtn}
            accessibilityLabel="Minimize call view"
          >
            <ArrowLeft size={19} color="#E6EBF5" />
          </Pressable>

          <View style={styles.topCenter}>
            <SaveraText variant="bodySemi" tone="onMidnight" numberOfLines={1}>
              {peerName}
            </SaveraText>
            <View style={styles.topStatusRow}>
              <View style={[styles.qualityDot, { backgroundColor: qualityColor }]} />
              <SaveraText variant="meta" style={{ color: "#B8C2E0", fontSize: 11 }}>
                {isVideoCall ? "VIDEO" : "VOICE"} • {formatTimer(elapsedSeconds)} •{" "}
                {connectionQuality.toUpperCase()}
              </SaveraText>
            </View>
          </View>

          <View style={styles.privacyChip}>
            <Shield size={12} color={theme.colors.mint} />
            <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
              NOT RECORDED
            </SaveraText>
          </View>
        </View>

        {/* Stage: WebRTC Video or Midnight Voice Presence */}
        <View style={styles.stageContainer}>
          {isVideoCall && (streams.remote || (streams.local && isVideoEnabled)) ? (
            <View style={styles.videoStage}>
              <VideoStreamView
                stream={streams.remote ?? streams.local}
                muted={!streams.remote}
                mirror={!streams.remote && isFrontCamera}
                style={styles.remoteVideo}
              />
              {streams.remote && streams.local && isVideoEnabled ? (
                <View style={styles.localPip}>
                  <VideoStreamView
                    stream={streams.local}
                    muted
                    mirror={isFrontCamera}
                    style={styles.localPipInner}
                  />
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.voiceStage}>
              <View
                style={[
                  styles.avatarHalo,
                  {
                    borderColor: isSpeakingAi
                      ? theme.colors.mint
                      : "rgba(183, 165, 255, 0.35)",
                  },
                ]}
              >
                <Avatar name={peerName} uri={resolveMediaUrl(peer?.avatar_url)} size={78} />
              </View>
              <View style={{ alignItems: "center", gap: 4 }}>
                <SaveraText variant="h2" tone="onMidnight">
                  {peerName}
                </SaveraText>
                <SaveraText variant="caption" style={{ color: "#9EA9C8" }}>
                  {displayCall?.status === "ringing"
                    ? "Ringing privately..."
                    : "Encrypted peer-to-peer call"}
                </SaveraText>
              </View>
            </View>
          )}
        </View>

        {/* Distinct AI Live Translation Card + Independent Listener Modes */}
        <GlassCard style={styles.translationCard}>
          <View style={styles.aiHeaderRow}>
            <View style={styles.aiIdentity}>
              <View
                style={[
                  styles.aiPulse,
                  {
                    backgroundColor: aiTranslationEnabled
                      ? theme.colors.mint
                      : "#6B7280",
                  },
                ]}
              />
              <Sparkles size={14} color={theme.colors.lavender} />
              <SaveraText variant="meta" tone="onMidnight">
                {aiTranslationEnabled ? "AI TRANSLATION ACTIVE" : "TRANSLATION PAUSED"}
              </SaveraText>
            </View>

            <Pressable
              onPress={() => void handleToggleTranslation()}
              style={[
                styles.toggleChip,
                {
                  backgroundColor: aiTranslationEnabled
                    ? "rgba(130, 230, 193, 0.2)"
                    : "rgba(255, 255, 255, 0.1)",
                  borderColor: aiTranslationEnabled
                    ? theme.colors.mint
                    : "rgba(255, 255, 255, 0.22)",
                },
              ]}
            >
              <SaveraText
                variant="meta"
                tone={aiTranslationEnabled ? "mint" : "onMidnight"}
                style={{ fontSize: 10 }}
              >
                {aiTranslationEnabled ? "ENABLED" : "TURN ON"}
              </SaveraText>
            </Pressable>
          </View>

          <View style={styles.pairAndWaveRow}>
            <Pressable
              onPress={() => setShowLangSetup(true)}
              style={styles.langChangeBtn}
              accessibilityLabel="Change call spoken and target languages"
            >
              <LanguagePairBadge nativeCode={mySpokenLang} targetCode={myListenLang} />
              <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
                CHANGE
              </SaveraText>
            </Pressable>
            <View style={{ flex: 1 }} />
            <AnimatedWaveform
              active={aiTranslationEnabled && (isSpeakingAi || displayCall?.status === "active")}
              barCount={10}
              height={22}
              color={isSpeakingAi ? theme.colors.mint : theme.colors.lavender}
            />
          </View>

          {/* 3 Independent Per-Listener Translation Modes */}
          <View style={styles.modeSelectorRow}>
            {TRANSLATION_MODE_DETAILS.map((m) => {
              const selected = myTranslationMode === m.mode;
              return (
                <Pressable
                  key={m.mode}
                  onPress={() => void handleSelectMode(m.mode)}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: selected
                        ? theme.colors.primary
                        : "rgba(255, 255, 255, 0.08)",
                      borderColor: selected
                        ? theme.colors.lavender
                        : "rgba(255, 255, 255, 0.16)",
                    },
                  ]}
                >
                  <SaveraText
                    variant="meta"
                    tone={selected ? "mint" : "secondary"}
                    numberOfLines={1}
                    style={{ fontSize: 9, opacity: selected ? 1 : 0.78 }}
                  >
                    {SHORT_MODE_LABELS[m.mode].tag}
                  </SaveraText>
                  <SaveraText
                    variant="meta"
                    tone="onMidnight"
                    numberOfLines={1}
                    style={{ fontSize: 10, opacity: selected ? 1 : 0.85 }}
                  >
                    {SHORT_MODE_LABELS[m.mode].label}
                  </SaveraText>
                </Pressable>
              );
            })}
          </View>
        </GlassCard>

        {/* Degradation Fallback / Non-Blocking Warning */}
        {fallbackNotice || callWarning ? (
          <View style={styles.warningPill}>
            <SaveraText variant="caption" tone="onMidnight">
              {fallbackNotice ?? callWarning}
            </SaveraText>
          </View>
        ) : null}

        {/* Subtitles Stream & Latency Metrics */}
        <View style={styles.subtitlesSection}>
          <View style={styles.subtitlesHeader}>
            <View style={styles.subtitlesHeaderLeft}>
              <Languages size={14} color={theme.colors.lavender} />
              <SaveraText variant="meta" tone="onMidnight">
                LIVE SUBTITLES
              </SaveraText>
            </View>

            <View style={styles.subtitlesHeaderRight}>
              {latestLatency ? (
                <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
                  {Math.round(latestLatency.total_e2e_ms)} MS E2E
                </SaveraText>
              ) : null}
              <Pressable
                onPress={() => setShowOriginalSubtitles(!showOriginalSubtitles)}
                style={styles.origToggleBtn}
              >
                <SaveraText variant="meta" tone="onMidnight" style={{ fontSize: 10 }}>
                  {showOriginalSubtitles ? "HIDE ORIG" : "SHOW ORIG"}
                </SaveraText>
              </Pressable>
            </View>
          </View>

          {!aiTranslationEnabled ? (
            <View style={styles.emptySubBox}>
              <SaveraText variant="caption" style={{ color: "#9EA9C8", textAlign: "center" }}>
                AI translation is muted for your ear. Your friend hears native call audio until you re-enable translation.
              </SaveraText>
            </View>
          ) : !showSubtitlesPane ? (
            <View style={styles.emptySubBox}>
              <SaveraText variant="caption" style={{ color: "#B8C2E0", textAlign: "center" }}>
                Mode A active — listening hands-free to translated speech aloud. Switch to Mode B or C above anytime to view live subtitles.
              </SaveraText>
            </View>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={styles.subScroll}
              contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
            >
              {liveSubtitles.length === 0 ? (
                <View style={styles.emptySubBox}>
                  <SaveraText variant="caption" style={{ color: "#9EA9C8", textAlign: "center" }}>
                    Speak naturally in English or Bahasa Indonesia. Completed phrases appear here in real time.
                  </SaveraText>
                </View>
              ) : (
                liveSubtitles.map((entry) => (
                  <View
                    key={entry.utterance_id}
                    style={[
                      styles.subBubble,
                      {
                        backgroundColor: entry.is_mine
                          ? "rgba(121, 92, 255, 0.22)"
                          : "rgba(255, 255, 255, 0.08)",
                        borderColor: entry.is_mine
                          ? "rgba(183, 165, 255, 0.35)"
                          : "rgba(255, 255, 255, 0.14)",
                      },
                    ]}
                  >
                    <View style={styles.subMetaRow}>
                      <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
                        {entry.is_mine ? "YOU" : peerName.toUpperCase()} •{" "}
                        {entry.source_language.toUpperCase()} →{" "}
                        {entry.target_language.toUpperCase()}
                      </SaveraText>
                      <View style={styles.subRightMeta}>
                        <SaveraText variant="meta" style={{ color: "#9EA9C8", fontSize: 10 }}>
                          {Math.round(entry.latency.total_e2e_ms)}ms
                        </SaveraText>
                        {!entry.is_mine ? (
                          <Pressable
                            onPress={() => void handleReplay(entry)}
                            style={styles.replayBtn}
                            accessibilityLabel="Replay translated audio"
                          >
                            {replayingId === entry.utterance_id ? (
                              <ActivityIndicator size="small" color={theme.colors.mint} />
                            ) : (
                              <>
                                <Volume2 size={12} color={theme.colors.mint} />
                                <SaveraText variant="meta" tone="mint" style={{ fontSize: 10 }}>
                                  REPLAY
                                </SaveraText>
                              </>
                            )}
                          </Pressable>
                        ) : null}
                      </View>
                    </View>

                    <SaveraText variant="bodySemi" tone="onMidnight">
                      {entry.translated_text}
                    </SaveraText>
                    {showOriginalSubtitles ? (
                      <SaveraText variant="caption" style={{ color: "#B8C2E0" }}>
                        {entry.original_text}
                      </SaveraText>
                    ) : null}
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </View>

        {/* Bottom Call Dock */}
        <View style={styles.controlsDock}>
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              saveraCallController.toggleMute();
            }}
            style={[
              styles.dockBtn,
              { backgroundColor: isMuted ? "#FFFFFF" : "rgba(255, 255, 255, 0.12)" },
            ]}
            accessibilityLabel={isMuted ? "Unmute microphone" : "Mute microphone"}
          >
            {isMuted ? (
              <MicOff size={20} color="#0A0E1C" />
            ) : (
              <Mic size={20} color="#FFFFFF" />
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              saveraCallController.toggleSpeaker();
            }}
            style={[
              styles.dockBtn,
              {
                backgroundColor: isSpeakerOn
                  ? "rgba(130, 230, 193, 0.24)"
                  : "rgba(255, 255, 255, 0.12)",
              },
            ]}
            accessibilityLabel={isSpeakerOn ? "Disable speaker" : "Enable speaker"}
          >
            {isSpeakerOn ? (
              <Volume2 size={20} color={theme.colors.mint} />
            ) : (
              <VolumeX size={20} color="#FFFFFF" />
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              saveraCallController.toggleVideo();
            }}
            style={[
              styles.dockBtn,
              {
                backgroundColor: isVideoEnabled
                  ? "rgba(121, 92, 255, 0.35)"
                  : "rgba(255, 255, 255, 0.12)",
              },
            ]}
            accessibilityLabel={isVideoEnabled ? "Turn camera off" : "Turn camera on"}
          >
            {isVideoEnabled ? (
              <Video size={20} color="#FFFFFF" />
            ) : (
              <VideoOff size={20} color="#FFFFFF" />
            )}
          </Pressable>

          {isVideoCall ? (
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                void saveraCallController.switchCamera();
              }}
              style={[styles.dockBtn, { backgroundColor: "rgba(255, 255, 255, 0.12)" }]}
              accessibilityLabel="Flip camera"
            >
              <RefreshCw size={19} color="#FFFFFF" />
            </Pressable>
          ) : null}

          {Platform.OS === "web" && aiTranslationEnabled ? (
            <Pressable
              onPress={() => saveraCallController.commitCurrentUtterance()}
              style={styles.commitBtn}
              accessibilityLabel="Translate current speech buffer"
            >
              <Sparkles size={15} color="#0A131F" />
              <SaveraText variant="meta" style={{ color: "#0A131F", fontSize: 10 }}>
                TRANSLATE
              </SaveraText>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => void handleEndCall()}
            disabled={ending}
            style={[styles.endCallBtn, { backgroundColor: theme.colors.coral }]}
            accessibilityLabel="End call"
          >
            <PhoneOff size={21} color="#FFFFFF" />
          </Pressable>
        </View>
      </SafeAreaView>

      <LanguageSetupModal
        visible={showLangSetup}
        title="Call Translation Languages"
        subtitle="Update what language you speak and what language incoming speech translates into mid-call."
        spokenQuestion="1. What language are you speaking?"
        targetQuestion="2. Translate what you hear & read into:"
        initialSpoken={mySpokenLang}
        initialTarget={myListenLang}
        confirmLabel="Apply Languages"
        onConfirm={async ({ spokenLanguage, targetLanguage }) => {
          await saveraCallController.setTranslationPreferences({
            spokenLanguage,
            targetLanguage,
          });
          setShowLangSetup(false);
        }}
        onClose={() => setShowLangSetup(false)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradientRoot: { flex: 1 },
  safe: { flex: 1, paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 4,
  },
  topIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  topCenter: { flex: 1, alignItems: "center", gap: 2 },
  topStatusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  qualityDot: { width: 7, height: 7, borderRadius: 4 },
  privacyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(130, 230, 193, 0.12)",
  },
  stageContainer: { height: 176, justifyContent: "center" },
  videoStage: { flex: 1, borderRadius: 18, overflow: "hidden", position: "relative" },
  remoteVideo: { width: "100%", height: "100%" },
  localPip: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 82,
    height: 110,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.45)",
  },
  localPipInner: { width: "100%", height: "100%" },
  voiceStage: { alignItems: "center", justifyContent: "center", gap: 10 },
  avatarHalo: {
    padding: 5,
    borderRadius: 999,
    borderWidth: 2,
  },
  translationCard: { padding: 12, gap: 10 },
  aiHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  aiIdentity: { flexDirection: "row", alignItems: "center", gap: 6 },
  aiPulse: { width: 8, height: 8, borderRadius: 4 },
  toggleChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pairAndWaveRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  langChangeBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  modeSelectorRow: { flexDirection: "row", gap: 6 },
  modePill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  warningPill: {
    backgroundColor: "rgba(255, 165, 89, 0.18)",
    borderColor: "rgba(255, 165, 89, 0.45)",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  subtitlesSection: { flex: 1, gap: 8, minHeight: 120 },
  subtitlesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  subtitlesHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
  subtitlesHeaderRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  origToggleBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  subScroll: { flex: 1 },
  emptySubBox: {
    flex: 1,
    minHeight: 84,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  subBubble: {
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  subMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  subRightMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  replayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(130, 230, 193, 0.14)",
  },
  controlsDock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  dockBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  commitBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#82E6C1",
  },
  endCallBtn: {
    width: 58,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
