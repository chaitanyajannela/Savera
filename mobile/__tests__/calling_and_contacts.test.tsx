import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import { IncomingCallOverlay } from "@/components/call/IncomingCallOverlay";
import { LanguageSetupModal } from "@/components/ui/LanguageSetupModal";
import { FALLBACK_LANGUAGES } from "@/constants/languages";
import { syncWsEventToCache } from "@/hooks/useMessagingQueries";
import { SOCIAL_CALL_KEYS } from "@/hooks/useSocialAndCallQueries";
import { authApi } from "@/services/authApi";
import { callingApi } from "@/services/callingApi";
import { saveraCallController } from "@/services/callController";
import { rtcAdapter } from "@/services/rtcAdapter";
import type {
  CrossPlatformPeerConnection,
  CrossPlatformStream,
  RtcAdapterHandlers,
} from "@/services/rtcTypes";
import { useAuthStore } from "@/store/authStore";
import { useCallStore } from "@/store/callStore";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { CallDetail } from "@/types/api";

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));

function makeSampleCall(overrides: Partial<CallDetail> = {}): CallDetail {
  return {
    id: "call-1",
    conversation_id: "convo-1",
    initiator_id: "user-alice",
    call_type: "video",
    status: "ringing",
    ai_translation_enabled: true,
    started_at: "2026-12-01T12:00:00Z",
    answered_at: null,
    ended_at: null,
    duration_seconds: null,
    ice_servers: [{ urls: ["stun:stun.l.google.com:19302"], username: null, credential: null }],
    participants: [
      {
        user_id: "user-alice",
        username: "alice_demo",
        display_name: "Alice Johnson",
        avatar_url: null,
        role: "caller",
        participant_status: "joined",
        spoken_language: "en",
        target_language: "en",
        translation_mode: "voice_translation",
        avg_e2e_latency_ms: null,
        joined_at: "2026-12-01T12:00:00Z",
        left_at: null,
      },
      {
        user_id: "user-budi",
        username: "budi_demo",
        display_name: "Budi Santoso",
        avatar_url: null,
        role: "callee",
        participant_status: "invited",
        spoken_language: "id",
        target_language: "id",
        translation_mode: "original_and_subtitles",
        avg_e2e_latency_ms: null,
        joined_at: null,
        left_at: null,
      },
    ],
    peer: {
      id: "user-alice",
      username: "alice_demo",
      display_name: "Alice Johnson",
      avatar_url: null,
      country: "United States",
      native_language: "en",
      preferred_translation_language: "id",
      online_status: "online",
      last_seen_at: null,
    },
    ...overrides,
  };
}

describe("SAVERA Phase 3-6 Calling, Translation & Contacts", () => {
  beforeEach(() => {
    saveraCallController.cleanup();
    useCallStore.getState().setIncomingCall(null);
    useCallStore.getState().clearActiveCall();
  });

  it("maintains independent listener translation modes, subtitles, and ephemeral teardown", () => {
    const store = useCallStore.getState();
    const call = makeSampleCall();
    store.setActiveCall(call, "user-budi");

    expect(useCallStore.getState().myTranslationMode).toBe("original_and_subtitles");
    expect(useCallStore.getState().isVideoEnabled).toBe(true);

    // Independent local listener mode switching does not alter remote participant mode
    store.setMyTranslationMode("voice_and_subtitles");
    expect(useCallStore.getState().myTranslationMode).toBe("voice_and_subtitles");
    const aliceParticipant = useCallStore
      .getState()
      .activeCall?.participants.find((p) => p.user_id === "user-alice");
    expect(aliceParticipant?.translation_mode).toBe("voice_translation");

    store.addSubtitle({
      utterance_id: "utt-1",
      seq: 1,
      speaker_id: "user-alice",
      is_mine: false,
      original_text: "Good morning Budi",
      translated_text: "Selamat pagi Budi",
      source_language: "en",
      target_language: "id",
      mode: "voice_and_subtitles",
      latency: {
        vad_ms: 8,
        stt_ms: 95,
        lang_id_ms: 2,
        mt_ms: 140,
        tts_ms: 110,
        total_e2e_ms: 355,
      },
      timestamp: "2026-12-01T12:00:05Z",
    });

    expect(useCallStore.getState().liveSubtitles).toHaveLength(1);
    expect(useCallStore.getState().latestLatency?.total_e2e_ms).toBe(355);

    store.clearActiveCall();
    expect(useCallStore.getState().activeCall).toBeNull();
    expect(useCallStore.getState().liveSubtitles).toHaveLength(0);
    expect(useCallStore.getState().latestLatency).toBeNull();
  });

  it("routes WebSocket friend requests and live call subtitles cleanly into caches", async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");
    const call = makeSampleCall();

    syncWsEventToCache(
      queryClient,
      {
        type: "friend_request.received",
        request: {
          id: "req-1",
          sender: call.peer!,
          receiver: { ...call.peer!, id: "user-budi", username: "budi_demo", display_name: "Budi Santoso" },
          status: "pending",
          note: "Let's connect!",
          responded_at: null,
          created_at: "2026-12-01T11:55:00Z",
        },
      },
      "user-budi"
    );

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOCIAL_CALL_KEYS.contactsOverview,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: SOCIAL_CALL_KEYS.notifications,
    });

    syncWsEventToCache(
      queryClient,
      { type: "call.invite", call },
      "user-budi"
    );

    await waitFor(() => {
      expect(useCallStore.getState().incomingCall?.id).toBe("call-1");
    });

    useCallStore.getState().setActiveCall({ ...call, status: "active" }, "user-budi");
    syncWsEventToCache(
      queryClient,
      {
        type: "call.subtitle",
        call_id: "call-1",
        utterance_id: "utt-ws-1",
        seq: 1,
        speaker_id: "user-alice",
        original_text: "How are you?",
        translated_text: "Apa kabar?",
        source_language: "en",
        target_language: "id",
        mode: "voice_and_subtitles",
        latency: {
          vad_ms: 5,
          stt_ms: 80,
          lang_id_ms: 2,
          mt_ms: 120,
          tts_ms: 95,
          total_e2e_ms: 302,
        },
      },
      "user-budi"
    );

    await waitFor(() => {
      expect(useCallStore.getState().liveSubtitles).toHaveLength(1);
    });
    expect(useCallStore.getState().liveSubtitles[0].translated_text).toBe("Apa kabar?");
  });

  it("renders incoming call overlay and handles decline action cleanly", async () => {
    const endCallSpy = jest
      .spyOn(callingApi, "endCall")
      .mockResolvedValueOnce(makeSampleCall({ status: "rejected" }));

    useAuthStore.setState({
      user: {
        id: "user-budi",
        email: "budi@example.com",
        username: "budi_demo",
        display_name: "Budi Santoso",
        avatar_url: null,
        country: "Indonesia",
        native_language: "id",
        preferred_translation_language: "en",
        bio: null,
        is_email_verified: true,
        online_status: "online",
        last_seen_at: null,
        created_at: "2026-12-01T10:00:00Z",
        preferences: {
          default_translation_mode: "voice_and_subtitles",
          auto_translate_messages: true,
          auto_translate_calls: true,
          ai_audio_processing_consent: true,
          retain_call_transcripts: false,
          show_online_status: true,
          show_last_seen: true,
          read_receipts_enabled: true,
          push_messages_enabled: true,
          push_calls_enabled: true,
          push_friend_requests_enabled: true,
          theme_mode: "dark",
          updated_at: "2026-12-01T10:00:00Z",
        },
      },
      accessToken: "token-budi",
      isAuthenticated: true,
      isHydrated: true,
    });

    useCallStore.getState().setIncomingCall(makeSampleCall());

    const { getByText, getByLabelText, unmount } = render(
      <ThemeProvider>
        <IncomingCallOverlay />
      </ThemeProvider>
    );

    expect(getByText("Alice Johnson")).toBeTruthy();
    expect(getByText("INCOMING VIDEO CALL • AI READY")).toBeTruthy();

    fireEvent.press(getByLabelText("Decline incoming call"));

    await waitFor(() => {
      expect(endCallSpy).toHaveBeenCalledWith("call-1", "rejected");
      expect(useCallStore.getState().incomingCall).toBeNull();
    });

    unmount();
    endCallSpy.mockRestore();
    await useAuthStore.getState().clearSession();
  });

  it("switches off camera and mic hardware immediately when video call completes locally", async () => {
    const localStream: CrossPlatformStream = {
      raw: {},
      setAudioEnabled: jest.fn(),
      setVideoEnabled: jest.fn(),
      getAudioTrack: () => null,
      stopAll: jest.fn(),
    };
    const remoteStream: CrossPlatformStream = {
      raw: {},
      setAudioEnabled: jest.fn(),
      setVideoEnabled: jest.fn(),
      getAudioTrack: () => null,
      stopAll: jest.fn(),
    };

    const captured: { handlers: RtcAdapterHandlers | null } = { handlers: null };
    const mockPc: CrossPlatformPeerConnection = {
      addIceCandidate: jest.fn(async () => {}),
      createOffer: jest.fn(async () => ({ type: "offer", sdp: "v=0-offer" })),
      createAnswer: jest.fn(async () => ({ type: "answer", sdp: "v=0-answer" })),
      setLocalDescription: jest.fn(async () => {}),
      setRemoteDescription: jest.fn(async () => {}),
      addStream: jest.fn(),
      getStatsSummary: jest.fn(async () => ({ rttMs: 42, packetsLost: 0 })),
      close: jest.fn(),
    };

    const mediaSpy = jest
      .spyOn(rtcAdapter, "acquireUserMedia")
      .mockResolvedValueOnce(localStream);
    const pcSpy = jest
      .spyOn(rtcAdapter, "createPeerConnection")
      .mockImplementationOnce((_ice, handlers) => {
        captured.handlers = handlers;
        return mockPc;
      });

    const latestStreams: Array<{ local: CrossPlatformStream | null; remote: CrossPlatformStream | null }> = [];
    const unsubscribe = saveraCallController.subscribeStreams((s) => latestStreams.push(s));

    const activeVideoCall = makeSampleCall({ call_type: "video", status: "active" });
    await saveraCallController.initializeActiveSession(activeVideoCall, "user-alice", "token-alice");

    expect(mediaSpy).toHaveBeenCalledWith({ audio: true, video: true, facingMode: "user" });
    expect(useCallStore.getState().isVideoEnabled).toBe(true);
    expect(mockPc.addStream).toHaveBeenCalledWith(localStream);

    captured.handlers?.onRemoteStream(remoteStream);
    expect(latestStreams[latestStreams.length - 1]).toEqual({
      local: localStream,
      remote: remoteStream,
    });

    saveraCallController.toggleVideo();
    expect(localStream.setVideoEnabled).toHaveBeenCalledWith(false);
    expect(useCallStore.getState().isVideoEnabled).toBe(false);

    // Hang up / end call immediately releases camera & mic tracks and closes peer connection
    saveraCallController.cleanup();

    expect(localStream.stopAll).toHaveBeenCalledTimes(1);
    expect(remoteStream.stopAll).toHaveBeenCalledTimes(1);
    expect(mockPc.close).toHaveBeenCalledTimes(1);
    expect(latestStreams[latestStreams.length - 1]).toEqual({ local: null, remote: null });
    expect(useCallStore.getState().isVideoEnabled).toBe(false);
    expect(useCallStore.getState().activeCall).toBeNull();

    unsubscribe();
    mediaSpy.mockRestore();
    pcSpy.mockRestore();
  });

  it("switches off camera immediately when remote peer ends video call over WebSocket", async () => {
    const localStream: CrossPlatformStream = {
      raw: {},
      setAudioEnabled: jest.fn(),
      setVideoEnabled: jest.fn(),
      getAudioTrack: () => null,
      stopAll: jest.fn(),
    };
    const mockPc: CrossPlatformPeerConnection = {
      addIceCandidate: jest.fn(async () => {}),
      createOffer: jest.fn(async () => ({ type: "offer", sdp: "v=0" })),
      createAnswer: jest.fn(async () => ({ type: "answer", sdp: "v=0" })),
      setLocalDescription: jest.fn(async () => {}),
      setRemoteDescription: jest.fn(async () => {}),
      addStream: jest.fn(),
      getStatsSummary: jest.fn(async () => ({ rttMs: 50, packetsLost: 0 })),
      close: jest.fn(),
    };

    const mediaSpy = jest
      .spyOn(rtcAdapter, "acquireUserMedia")
      .mockResolvedValueOnce(localStream);
    const pcSpy = jest.spyOn(rtcAdapter, "createPeerConnection").mockReturnValueOnce(mockPc);

    const videoCall = makeSampleCall({ call_type: "video", status: "active" });
    await saveraCallController.initializeActiveSession(videoCall, "user-alice", "token-alice");

    expect(useCallStore.getState().isVideoEnabled).toBe(true);

    await saveraCallController.handleWsEvent(
      { type: "call.ended", call: { ...videoCall, status: "ended" } },
      "user-alice"
    );

    expect(localStream.stopAll).toHaveBeenCalledTimes(1);
    expect(mockPc.close).toHaveBeenCalledTimes(1);
    expect(useCallStore.getState().isVideoEnabled).toBe(false);
    expect(useCallStore.getState().activeCall).toBeNull();

    mediaSpy.mockRestore();
    pcSpy.mockRestore();
  });

  it("stops late-resolving camera stream if video call ends during hardware startup", async () => {
    let resolveMedia!: (stream: CrossPlatformStream | null) => void;
    const mediaSpy = jest.spyOn(rtcAdapter, "acquireUserMedia").mockImplementationOnce(
      () =>
        new Promise<CrossPlatformStream | null>((resolve) => {
          resolveMedia = resolve;
        })
    );

    const lateStream: CrossPlatformStream = {
      raw: {},
      setAudioEnabled: jest.fn(),
      setVideoEnabled: jest.fn(),
      getAudioTrack: () => null,
      stopAll: jest.fn(),
    };

    const initPromise = saveraCallController.initializeActiveSession(
      makeSampleCall({ call_type: "video", status: "ringing" }),
      "user-alice",
      "token-alice"
    );

    // End the call before getUserMedia settles
    saveraCallController.cleanup();
    resolveMedia(lateStream);
    await initPromise;

    expect(lateStream.stopAll).toHaveBeenCalledTimes(1);
    expect(useCallStore.getState().activeCall).toBeNull();
    expect(useCallStore.getState().isVideoEnabled).toBe(false);

    mediaSpy.mockRestore();
  });

  it("prompts user to choose spoken and translation target languages interactively", async () => {
    const langSpy = jest.spyOn(authApi, "getLanguages").mockResolvedValueOnce({
      languages: FALLBACK_LANGUAGES,
      google_oauth_enabled: false,
    });
    const onConfirm = jest.fn();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    const { getByText, getByLabelText, unmount } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <LanguageSetupModal
            visible
            initialSpoken="en"
            initialTarget="id"
            confirmLabel="Start Voice Call"
            onConfirm={onConfirm}
            onClose={jest.fn()}
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(getByText("1. What language do you speak?")).toBeTruthy();
    expect(getByText("2. Translate incoming messages & speech to:")).toBeTruthy();

    fireEvent.press(getByLabelText("Speak Indonesian"));
    fireEvent.press(getByLabelText("Translate to English"));
    fireEvent.press(getByText("Start Voice Call"));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith({
        spokenLanguage: "id",
        targetLanguage: "en",
      });
    });

    unmount();
    qc.clear();
    langSpy.mockRestore();
  });
});
