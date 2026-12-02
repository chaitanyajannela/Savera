import { create } from "zustand";

import type {
  CallDetail,
  CallLatencyMetrics,
  LiveSubtitleEntry,
  TranslationMode,
} from "@/types/api";

export type ConnectionQuality = "excellent" | "good" | "poor" | "reconnecting";

interface CallStoreState {
  currentUserId: string | null;
  incomingCall: CallDetail | null;
  activeCall: CallDetail | null;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isVideoEnabled: boolean;
  isFrontCamera: boolean;
  connectionQuality: ConnectionQuality;
  aiTranslationEnabled: boolean;
  myTranslationMode: TranslationMode;
  showOriginalSubtitles: boolean;
  isSpeakingAi: boolean;
  liveSubtitles: LiveSubtitleEntry[];
  latestLatency: CallLatencyMetrics | null;
  fallbackNotice: string | null;
  callWarning: string | null;

  setIncomingCall: (call: CallDetail | null) => void;
  setActiveCall: (call: CallDetail | null, currentUserId?: string) => void;
  updateCallSnapshot: (call: CallDetail, currentUserId?: string) => void;
  setMuted: (muted: boolean) => void;
  setSpeakerOn: (speaker: boolean) => void;
  setVideoEnabled: (enabled: boolean) => void;
  setFrontCamera: (front: boolean) => void;
  setConnectionQuality: (quality: ConnectionQuality) => void;
  setAiTranslationEnabled: (enabled: boolean) => void;
  setMyTranslationMode: (mode: TranslationMode) => void;
  setShowOriginalSubtitles: (show: boolean) => void;
  setIsSpeakingAi: (speaking: boolean) => void;
  addSubtitle: (entry: LiveSubtitleEntry) => void;
  setLatestLatency: (metrics: CallLatencyMetrics | null) => void;
  setFallbackNotice: (notice: string | null) => void;
  setCallWarning: (warning: string | null) => void;
  clearActiveCall: () => void;
}

export const useCallStore = create<CallStoreState>((set) => ({
  currentUserId: null,
  incomingCall: null,
  activeCall: null,
  isMuted: false,
  isSpeakerOn: true,
  isVideoEnabled: false,
  isFrontCamera: true,
  connectionQuality: "excellent",
  aiTranslationEnabled: true,
  myTranslationMode: "voice_and_subtitles",
  showOriginalSubtitles: true,
  isSpeakingAi: false,
  liveSubtitles: [],
  latestLatency: null,
  fallbackNotice: null,
  callWarning: null,

  setIncomingCall: (incomingCall) => set({ incomingCall }),

  setActiveCall: (call, currentUserId) =>
    set(() => {
      if (!call) {
        return { activeCall: null, currentUserId: currentUserId ?? null };
      }
      const myPart = currentUserId
        ? call.participants.find((p) => p.user_id === currentUserId)
        : undefined;
      const mode =
        (myPart?.translation_mode as TranslationMode | undefined) ?? "voice_and_subtitles";
      return {
        currentUserId: currentUserId ?? null,
        incomingCall: null,
        activeCall: call,
        isMuted: false,
        isSpeakerOn: true,
        isVideoEnabled: call.call_type === "video",
        isFrontCamera: true,
        connectionQuality: "excellent",
        aiTranslationEnabled: call.ai_translation_enabled,
        myTranslationMode: mode,
        liveSubtitles: [],
        latestLatency: null,
        fallbackNotice: null,
        callWarning: null,
      };
    }),

  updateCallSnapshot: (call, currentUserId) =>
    set((state) => {
      const uid = currentUserId ?? state.currentUserId;
      const myPart = uid
        ? call.participants.find((p) => p.user_id === uid)
        : undefined;
      return {
        incomingCall:
          state.incomingCall?.id === call.id
            ? call.status === "ringing"
              ? call
              : null
            : state.incomingCall,
        activeCall:
          state.activeCall?.id === call.id ? call : state.activeCall,
        myTranslationMode:
          state.activeCall?.id === call.id && myPart
            ? ((myPart.translation_mode as TranslationMode) || state.myTranslationMode)
            : state.myTranslationMode,
      };
    }),

  setMuted: (isMuted) => set({ isMuted }),
  setSpeakerOn: (isSpeakerOn) => set({ isSpeakerOn }),
  setVideoEnabled: (isVideoEnabled) => set({ isVideoEnabled }),
  setFrontCamera: (isFrontCamera) => set({ isFrontCamera }),
  setConnectionQuality: (connectionQuality) => set({ connectionQuality }),
  setAiTranslationEnabled: (aiTranslationEnabled) => set({ aiTranslationEnabled }),
  setMyTranslationMode: (myTranslationMode) => set({ myTranslationMode }),
  setShowOriginalSubtitles: (showOriginalSubtitles) => set({ showOriginalSubtitles }),
  setIsSpeakingAi: (isSpeakingAi) => set({ isSpeakingAi }),

  addSubtitle: (entry) =>
    set((state) => {
      const filtered = state.liveSubtitles.filter(
        (item) => item.utterance_id !== entry.utterance_id
      );
      return {
        liveSubtitles: [...filtered, entry].slice(-30),
        latestLatency: entry.latency,
        fallbackNotice: null,
      };
    }),

  setLatestLatency: (latestLatency) => set({ latestLatency }),
  setFallbackNotice: (fallbackNotice) => set({ fallbackNotice }),
  setCallWarning: (callWarning) => set({ callWarning }),

  clearActiveCall: () =>
    set({
      incomingCall: null,
      activeCall: null,
      isMuted: false,
      isVideoEnabled: false,
      isSpeakingAi: false,
      liveSubtitles: [],
      latestLatency: null,
      fallbackNotice: null,
      callWarning: null,
    }),
}));
