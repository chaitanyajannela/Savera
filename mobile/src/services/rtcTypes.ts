import type { IceServerConfig } from "@/types/api";

export interface RtcSessionDescriptionPayload {
  type: string;
  sdp: string;
}

export interface RtcIceCandidatePayload {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
}

export interface CrossPlatformStream {
  raw: unknown;
  setAudioEnabled: (enabled: boolean) => void;
  setVideoEnabled: (enabled: boolean) => void;
  getAudioTrack: () => MediaStreamTrack | null;
  stopAll: () => void;
}

export interface CrossPlatformPeerConnection {
  addIceCandidate: (candidate: RtcIceCandidatePayload) => Promise<void>;
  createOffer: () => Promise<RtcSessionDescriptionPayload>;
  createAnswer: () => Promise<RtcSessionDescriptionPayload>;
  setLocalDescription: (desc: RtcSessionDescriptionPayload) => Promise<void>;
  setRemoteDescription: (desc: RtcSessionDescriptionPayload) => Promise<void>;
  addStream: (stream: CrossPlatformStream) => void;
  getStatsSummary: () => Promise<{ rttMs: number | null; packetsLost: number }>;
  close: () => void;
}

export interface RtcAdapterHandlers {
  onIceCandidate: (candidate: RtcIceCandidatePayload) => void;
  onRemoteStream: (stream: CrossPlatformStream) => void;
  onConnectionStateChange: (state: string) => void;
}

export interface RtcAdapter {
  isSupported: () => boolean;
  acquireUserMedia: (opts: {
    audio: boolean;
    video: boolean;
    facingMode?: "user" | "environment";
  }) => Promise<CrossPlatformStream | null>;
  createPeerConnection: (
    iceServers: IceServerConfig[],
    handlers: RtcAdapterHandlers
  ) => CrossPlatformPeerConnection | null;
}
