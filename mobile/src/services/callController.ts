import { Audio } from "expo-av";
import { Platform } from "react-native";

import { callingApi } from "@/services/callingApi";
import { rtcAdapter } from "@/services/rtcAdapter";
import type {
  CrossPlatformPeerConnection,
  CrossPlatformStream,
  RtcIceCandidatePayload,
  RtcSessionDescriptionPayload,
} from "@/services/rtcTypes";
import { buildCallAudioWsUrl, chatWsClient } from "@/services/wsClient";
import { useCallStore } from "@/store/callStore";
import type { CallDetail, ChatWsEvent, TranslationMode } from "@/types/api";

type StreamListener = (streams: {
  local: CrossPlatformStream | null;
  remote: CrossPlatformStream | null;
}) => void;

function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): ArrayBuffer {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out.buffer;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i += 1) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, input[srcIdx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out.buffer;
}

class SaveraCallController {
  private peerConnection: CrossPlatformPeerConnection | null = null;
  private localStream: CrossPlatformStream | null = null;
  private remoteStream: CrossPlatformStream | null = null;
  private audioWs: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private remoteWebAudioEl: HTMLAudioElement | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private durationCleanupPending = false;
  private pendingIceCandidates: RtcIceCandidatePayload[] = [];
  private streamListeners = new Set<StreamListener>();
  private offerSentForCallId: string | null = null;
  private sessionEpoch = 0;

  // Strict FIFO playback queue preventing overlapping translated speech
  private audioQueue: Array<{ base64: string; epoch: number }> = [];
  private isPlayingAudio = false;
  private activeWebPlayer: HTMLAudioElement | null = null;
  private activeNativeSound: Audio.Sound | null = null;
  private minValidEpoch = 0;

  subscribeStreams(listener: StreamListener): () => void {
    this.streamListeners.add(listener);
    listener({ local: this.localStream, remote: this.remoteStream });
    return () => {
      this.streamListeners.delete(listener);
    };
  }

  private notifyStreamListeners(): void {
    for (const listener of this.streamListeners) {
      listener({ local: this.localStream, remote: this.remoteStream });
    }
  }

  async initializeActiveSession(
    call: CallDetail,
    currentUserId: string,
    accessToken: string
  ): Promise<void> {
    if (this.durationCleanupPending) {
      this.cleanup();
    }
    this.sessionEpoch += 1;
    const capturedSessionEpoch = this.sessionEpoch;
    this.durationCleanupPending = true;
    this.offerSentForCallId = null;
    useCallStore.getState().setActiveCall(call, currentUserId);

    const stream = await rtcAdapter.acquireUserMedia({
      audio: true,
      video: call.call_type === "video",
      facingMode: "user",
    });
    if (capturedSessionEpoch !== this.sessionEpoch) {
      // Call ended before camera/mic acquisition resolved — switch hardware off immediately
      stream?.stopAll();
      return;
    }
    this.localStream = stream;
    if (!stream) {
      useCallStore
        .getState()
        .setCallWarning("Microphone/camera unavailable on this device — AI subtitles remain active.");
    }
    this.notifyStreamListeners();

    const pc = rtcAdapter.createPeerConnection(call.ice_servers, {
      onIceCandidate: (cand) => {
        chatWsClient.sendSignal({
          type: "call.ice",
          call_id: call.id,
          candidate: cand,
        });
      },
      onRemoteStream: (remote) => {
        this.remoteStream = remote;
        this.attachWebRemoteAudio(remote);
        this.notifyStreamListeners();
      },
      onConnectionStateChange: (state) => {
        if (state === "connected") {
          useCallStore.getState().setConnectionQuality("excellent");
        } else if (state === "connecting") {
          useCallStore.getState().setConnectionQuality("reconnecting");
        } else if (state === "disconnected" || state === "failed") {
          useCallStore.getState().setConnectionQuality("poor");
        }
      },
    });
    this.peerConnection = pc;

    if (pc && stream) {
      pc.addStream(stream);
    }

    if (pc) {
      this.statsTimer = setInterval(() => {
        void this.pollStats(call.id);
      }, 5000);
    }

    this.connectAudioStreamSocket(call.id, accessToken);
    if (Platform.OS === "web" && stream) {
      this.startWebMicrophoneCapture(stream);
    }

    if (call.status === "active" && call.initiator_id === currentUserId) {
      await this.maybeSendOffer(call.id);
    }
  }

  private async pollStats(callId: string): Promise<void> {
    if (!this.peerConnection) return;
    const summary = await this.peerConnection.getStatsSummary();
    if (summary.rttMs === null) return;
    const quality =
      summary.rttMs < 130 ? "excellent" : summary.rttMs < 320 ? "good" : "poor";
    useCallStore.getState().setConnectionQuality(quality);
    chatWsClient.sendSignal({
      type: "call.quality",
      call_id: callId,
      rtt_ms: summary.rttMs,
      quality,
    });
  }

  private async maybeSendOffer(callId: string): Promise<void> {
    if (!this.peerConnection || this.offerSentForCallId === callId) return;
    this.offerSentForCallId = callId;
    try {
      const offer = await this.peerConnection.createOffer();
      await this.peerConnection.setLocalDescription(offer);
      chatWsClient.sendSignal({
        type: "call.sdp",
        call_id: callId,
        description: offer,
      });
    } catch {
      this.offerSentForCallId = null;
    }
  }

  private attachWebRemoteAudio(remote: CrossPlatformStream): void {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const raw = remote.raw as MediaStream;
    if (!this.remoteWebAudioEl) {
      const el = document.createElement("audio");
      el.autoplay = true;
      this.remoteWebAudioEl = el;
    }
    this.remoteWebAudioEl.srcObject = raw;
    this.syncRemoteAudioRouting();
    void this.remoteWebAudioEl.play().catch(() => {});
  }

  syncRemoteAudioRouting(): void {
    const state = useCallStore.getState();
    const shouldMuteRawRemote =
      state.aiTranslationEnabled &&
      state.myTranslationMode !== "original_and_subtitles" &&
      !state.fallbackNotice;

    if (this.remoteWebAudioEl) {
      this.remoteWebAudioEl.muted = !state.isSpeakerOn || shouldMuteRawRemote;
    }
  }

  private connectAudioStreamSocket(callId: string, accessToken: string): void {
    if (!accessToken || typeof WebSocket === "undefined") return;
    const ws = new WebSocket(buildCallAudioWsUrl(callId, accessToken));
    ws.binaryType = "arraybuffer";
    this.audioWs = ws;
  }

  private startWebMicrophoneCapture(stream: CrossPlatformStream): void {
    const track = stream.getAudioTrack();
    if (!track || typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.audioContext = ctx;
      const micOnly = new MediaStream([track]);
      const source = ctx.createMediaStreamSource(micOnly);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      // Zero-gain sink keeps AudioContext driving onaudioprocess without creating speaker feedback
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (ev) => {
        const state = useCallStore.getState();
        if (state.isMuted || !state.activeCall) return;
        if (!this.audioWs || this.audioWs.readyState !== WebSocket.OPEN) return;

        const channelData = ev.inputBuffer.getChannelData(0);
        const pcmBuffer = downsampleFloat32ToInt16(channelData, ctx.sampleRate, 16000);
        try {
          this.audioWs.send(pcmBuffer);
        } catch {
          // Ignore send errors on socket closing
        }
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
      this.scriptProcessor = processor;
    } catch {
      // AudioContext capture unavailable
    }
  }

  async handleWsEvent(event: ChatWsEvent, currentUserId: string | undefined): Promise<void> {
    const active = useCallStore.getState().activeCall;

    if (event.type === "call.invite") {
      useCallStore.getState().setIncomingCall(event.call);
      return;
    }

    if (event.type === "call.accepted") {
      useCallStore.getState().updateCallSnapshot(event.call, currentUserId);
      if (
        active?.id === event.call.id &&
        event.call.initiator_id === currentUserId
      ) {
        await this.maybeSendOffer(event.call.id);
      }
      return;
    }

    if (event.type === "call.settings_updated") {
      useCallStore.getState().updateCallSnapshot(event.call, currentUserId);
      this.syncRemoteAudioRouting();
      return;
    }

    if (event.type === "call.ended") {
      useCallStore.getState().updateCallSnapshot(event.call, currentUserId);
      if (active?.id === event.call.id) {
        this.cleanup();
      } else if (useCallStore.getState().incomingCall?.id === event.call.id) {
        useCallStore.getState().setIncomingCall(null);
      }
      return;
    }

    if (!active) return;

    if (event.type === "call.sdp" && event.call_id === active.id && this.peerConnection) {
      const desc: RtcSessionDescriptionPayload = event.description;
      await this.peerConnection.setRemoteDescription(desc);
      if (desc.type === "offer") {
        const answer = await this.peerConnection.createAnswer();
        await this.peerConnection.setLocalDescription(answer);
        chatWsClient.sendSignal({
          type: "call.sdp",
          call_id: active.id,
          description: answer,
        });
      }
      for (const pending of this.pendingIceCandidates) {
        await this.peerConnection.addIceCandidate(pending);
      }
      this.pendingIceCandidates = [];
      return;
    }

    if (event.type === "call.ice" && event.call_id === active.id) {
      const cand = event.candidate;
      if (!this.peerConnection) {
        this.pendingIceCandidates.push(cand);
      } else {
        await this.peerConnection.addIceCandidate(cand);
      }
      return;
    }

    if (event.type === "call.subtitle" && event.call_id === active.id) {
      useCallStore.getState().addSubtitle({
        utterance_id: event.utterance_id,
        seq: event.seq,
        speaker_id: event.speaker_id,
        is_mine: false,
        original_text: event.original_text,
        translated_text: event.translated_text,
        source_language: event.source_language,
        target_language: event.target_language,
        mode: event.mode,
        latency: event.latency,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (event.type === "call.subtitle_echo" && event.call_id === active.id) {
      useCallStore.getState().addSubtitle({
        utterance_id: event.utterance_id,
        seq: event.seq,
        speaker_id: currentUserId ?? "",
        is_mine: true,
        original_text: event.original_text,
        translated_text: event.translated_text,
        source_language: event.source_language,
        target_language: event.target_language,
        mode: useCallStore.getState().myTranslationMode,
        latency: event.latency,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (event.type === "call.translated_audio" && event.call_id === active.id) {
      const st = useCallStore.getState();
      if (!st.aiTranslationEnabled || st.myTranslationMode === "original_and_subtitles") {
        return;
      }
      st.setLatestLatency(event.latency);
      this.enqueueAudio(event.audio_base64, event.epoch);
      return;
    }

    if (event.type === "call.translation_fallback" && event.call_id === active.id) {
      useCallStore
        .getState()
        .setFallbackNotice(`${event.reason} — continuing with original call audio.`);
      this.syncRemoteAudioRouting();
    }
  }

  enqueueAudio(base64Wav: string, epoch = this.minValidEpoch): void {
    if (epoch < this.minValidEpoch) return;
    this.audioQueue.push({ base64: base64Wav, epoch });
    if (!this.isPlayingAudio) {
      void this.drainAudioQueue();
    }
  }

  flushPlaybackQueue(): void {
    this.minValidEpoch += 1;
    this.audioQueue = [];
    if (this.activeWebPlayer) {
      this.activeWebPlayer.pause();
      this.activeWebPlayer = null;
    }
    if (this.activeNativeSound) {
      void this.activeNativeSound.unloadAsync();
      this.activeNativeSound = null;
    }
    this.isPlayingAudio = false;
    useCallStore.getState().setIsSpeakingAi(false);
    if (this.audioWs && this.audioWs.readyState === WebSocket.OPEN) {
      this.audioWs.send(JSON.stringify({ type: "audio.interrupt" }));
    }
  }

  private async drainAudioQueue(): Promise<void> {
    if (this.isPlayingAudio) return;
    this.isPlayingAudio = true;
    useCallStore.getState().setIsSpeakingAi(true);

    try {
      while (this.audioQueue.length > 0) {
        const next = this.audioQueue.shift();
        if (!next || next.epoch < this.minValidEpoch) continue;
        await this.playSingleWav(next.base64);
      }
    } finally {
      this.isPlayingAudio = false;
      useCallStore.getState().setIsSpeakingAi(false);
    }
  }

  private playSingleWav(base64Wav: string): Promise<void> {
    const uri = `data:audio/wav;base64,${base64Wav}`;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      return new Promise((resolve) => {
        const audio = new window.Audio(uri);
        this.activeWebPlayer = audio;
        const finish = () => {
          this.activeWebPlayer = null;
          resolve();
        };
        audio.onended = finish;
        audio.onerror = finish;
        void audio.play().catch(finish);
      });
    }

    return new Promise((resolve) => {
      Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true },
        (status) => {
          if (status.isLoaded && status.didJustFinish) {
            void this.activeNativeSound?.unloadAsync();
            this.activeNativeSound = null;
            resolve();
          }
        }
      )
        .then(({ sound }) => {
          this.activeNativeSound = sound;
        })
        .catch(() => resolve());
    });
  }

  toggleMute(): void {
    const next = !useCallStore.getState().isMuted;
    useCallStore.getState().setMuted(next);
    this.localStream?.setAudioEnabled(!next);
    if (next) {
      this.commitCurrentUtterance();
    }
  }

  toggleSpeaker(): void {
    const next = !useCallStore.getState().isSpeakerOn;
    useCallStore.getState().setSpeakerOn(next);
    this.syncRemoteAudioRouting();
  }

  toggleVideo(): void {
    const next = !useCallStore.getState().isVideoEnabled;
    useCallStore.getState().setVideoEnabled(next);
    this.localStream?.setVideoEnabled(next);
  }

  async switchCamera(): Promise<void> {
    const current = useCallStore.getState();
    const nextFront = !current.isFrontCamera;
    current.setFrontCamera(nextFront);
    if (!current.activeCall || current.activeCall.call_type !== "video") return;
    const capturedSessionEpoch = this.sessionEpoch;
    const replacement = await rtcAdapter.acquireUserMedia({
      audio: true,
      video: current.isVideoEnabled,
      facingMode: nextFront ? "user" : "environment",
    });
    if (!replacement) return;
    if (capturedSessionEpoch !== this.sessionEpoch || !useCallStore.getState().activeCall) {
      replacement.stopAll();
      return;
    }
    this.localStream?.stopAll();
    this.localStream = replacement;
    replacement.setAudioEnabled(!current.isMuted);
    replacement.setVideoEnabled(current.isVideoEnabled);
    this.peerConnection?.addStream(replacement);
    this.notifyStreamListeners();
  }

  async setTranslationPreferences(opts: {
    aiTranslationEnabled?: boolean;
    translationMode?: TranslationMode;
    spokenLanguage?: string;
    targetLanguage?: string;
  }): Promise<void> {
    const st = useCallStore.getState();
    const call = st.activeCall;
    if (!call) return;

    if (typeof opts.aiTranslationEnabled === "boolean") {
      st.setAiTranslationEnabled(opts.aiTranslationEnabled);
      if (!opts.aiTranslationEnabled) {
        this.flushPlaybackQueue();
      }
    }
    if (opts.translationMode) {
      st.setMyTranslationMode(opts.translationMode);
      if (opts.translationMode === "original_and_subtitles") {
        this.flushPlaybackQueue();
      }
    }
    this.syncRemoteAudioRouting();
    try {
      const updated = await callingApi.updateMySettings(call.id, {
        ai_translation_enabled: opts.aiTranslationEnabled,
        translation_mode: opts.translationMode,
        spoken_language: opts.spokenLanguage,
        target_language: opts.targetLanguage,
      });
      useCallStore.getState().updateCallSnapshot(updated);
    } catch {
      // Keep non-blocking local control if temporary network blip occurs
    }
  }

  commitCurrentUtterance(): void {
    if (this.audioWs && this.audioWs.readyState === WebSocket.OPEN) {
      this.audioWs.send(JSON.stringify({ type: "audio.commit", sample_rate_hz: 16000 }));
    }
  }

  cleanup(): void {
    this.sessionEpoch += 1;
    this.durationCleanupPending = false;
    this.offerSentForCallId = null;
    this.pendingIceCandidates = [];
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    this.flushPlaybackQueue();

    if (this.scriptProcessor) {
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.audioWs) {
      try {
        this.audioWs.close();
      } catch {
        // Ignore close errors
      }
      this.audioWs = null;
    }
    if (this.remoteWebAudioEl) {
      this.remoteWebAudioEl.srcObject = null;
      this.remoteWebAudioEl = null;
    }
    if (this.localStream) {
      this.localStream.stopAll();
      this.localStream = null;
    }
    if (this.remoteStream) {
      this.remoteStream.stopAll();
      this.remoteStream = null;
    }
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }
    this.notifyStreamListeners();
    useCallStore.getState().clearActiveCall();
  }
}

export const saveraCallController = new SaveraCallController();
