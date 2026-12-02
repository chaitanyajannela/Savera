import {
  mediaDevices,
  MediaStream as RNMediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from "react-native-webrtc";

import type {
  CrossPlatformPeerConnection,
  CrossPlatformStream,
  RtcAdapter,
  RtcAdapterHandlers,
} from "@/services/rtcTypes";
import type { IceServerConfig } from "@/types/api";

function wrapNativeStream(stream: RNMediaStream): CrossPlatformStream {
  return {
    raw: stream,
    setAudioEnabled: (enabled) => {
      for (const track of stream.getAudioTracks()) {
        track.enabled = enabled;
      }
    },
    setVideoEnabled: (enabled) => {
      for (const track of stream.getVideoTracks()) {
        track.enabled = enabled;
      }
    },
    getAudioTrack: () => null,
    stopAll: () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    },
  };
}

export const rtcAdapter: RtcAdapter = {
  isSupported: () => true,

  acquireUserMedia: async ({ audio, video, facingMode = "user" }) => {
    try {
      const stream = (await mediaDevices.getUserMedia({
        audio,
        video: video ? { facingMode } : false,
      })) as unknown as RNMediaStream;
      return wrapNativeStream(stream);
    } catch {
      return null;
    }
  },

  createPeerConnection: (
    iceServers: IceServerConfig[],
    handlers: RtcAdapterHandlers
  ): CrossPlatformPeerConnection | null => {
    const pc = new RTCPeerConnection({
      iceServers: iceServers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    });

    const pcAny = pc as unknown as Record<string, unknown>;
    pcAny.onicecandidate = (event: {
      candidate?: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
    }) => {
      if (event.candidate) {
        handlers.onIceCandidate({
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    pcAny.ontrack = (event: { streams?: RNMediaStream[] }) => {
      if (event.streams && event.streams[0]) {
        handlers.onRemoteStream(wrapNativeStream(event.streams[0]));
      }
    };

    pcAny.onconnectionstatechange = () => {
      const state = (pc as unknown as { connectionState?: string }).connectionState ?? "connected";
      handlers.onConnectionStateChange(state);
    };

    return {
      addIceCandidate: async (candidate) => {
        if (!candidate.candidate) return;
        await pc.addIceCandidate(
          new RTCIceCandidate({
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid ?? undefined,
            sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
          })
        );
      },
      createOffer: async () => {
        const offer = await pc.createOffer({});
        return { type: offer.type ?? "offer", sdp: offer.sdp ?? "" };
      },
      createAnswer: async () => {
        const answer = await pc.createAnswer();
        return { type: answer.type ?? "answer", sdp: answer.sdp ?? "" };
      },
      setLocalDescription: async (desc) => {
        await pc.setLocalDescription(
          new RTCSessionDescription({ type: desc.type, sdp: desc.sdp })
        );
      },
      setRemoteDescription: async (desc) => {
        await pc.setRemoteDescription(
          new RTCSessionDescription({ type: desc.type, sdp: desc.sdp })
        );
      },
      addStream: (wrapped) => {
        const raw = wrapped.raw as RNMediaStream;
        for (const track of raw.getTracks()) {
          pc.addTrack(track, raw);
        }
      },
      getStatsSummary: async () => ({ rttMs: null, packetsLost: 0 }),
      close: () => {
        try {
          const pcTracks = pc as unknown as {
            getSenders?: () => Array<{ track?: { stop?: () => void } | null }>;
            getReceivers?: () => Array<{ track?: { stop?: () => void } | null }>;
          };
          for (const sender of pcTracks.getSenders?.() ?? []) {
            sender.track?.stop?.();
          }
          for (const receiver of pcTracks.getReceivers?.() ?? []) {
            receiver.track?.stop?.();
          }
        } catch {
          // Ignore track stop errors while closing native peer connection
        }
        pc.close();
      },
    };
  },
};
