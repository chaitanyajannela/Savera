import type {
  CrossPlatformPeerConnection,
  CrossPlatformStream,
  RtcAdapter,
  RtcAdapterHandlers,
} from "@/services/rtcTypes";
import type { IceServerConfig } from "@/types/api";

function wrapWebStream(stream: MediaStream): CrossPlatformStream {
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
    getAudioTrack: () => stream.getAudioTracks()[0] ?? null,
    stopAll: () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    },
  };
}

export const rtcAdapter: RtcAdapter = {
  isSupported: () =>
    typeof window !== "undefined" && typeof RTCPeerConnection !== "undefined",

  acquireUserMedia: async ({ audio, video, facingMode = "user" }) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audio
          ? {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            }
          : false,
        video: video ? { facingMode } : false,
      });
      return wrapWebStream(stream);
    } catch {
      // Fallback: if video camera unavailable, try audio-only cleanly
      if (video && audio) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          return wrapWebStream(audioOnly);
        } catch {
          return null;
        }
      }
      return null;
    }
  },

  createPeerConnection: (
    iceServers: IceServerConfig[],
    handlers: RtcAdapterHandlers
  ): CrossPlatformPeerConnection | null => {
    if (typeof RTCPeerConnection === "undefined") {
      return null;
    }
    const pc = new RTCPeerConnection({
      iceServers: iceServers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        handlers.onIceCandidate({
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      handlers.onRemoteStream(wrapWebStream(stream));
    };

    pc.onconnectionstatechange = () => {
      handlers.onConnectionStateChange(pc.connectionState);
    };

    return {
      addIceCandidate: async (candidate) => {
        if (!candidate.candidate) return;
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      },
      createOffer: async () => {
        const offer = await pc.createOffer();
        return { type: offer.type, sdp: offer.sdp ?? "" };
      },
      createAnswer: async () => {
        const answer = await pc.createAnswer();
        return { type: answer.type, sdp: answer.sdp ?? "" };
      },
      setLocalDescription: async (desc) => {
        await pc.setLocalDescription({
          type: desc.type as RTCSdpType,
          sdp: desc.sdp,
        });
      },
      setRemoteDescription: async (desc) => {
        await pc.setRemoteDescription({
          type: desc.type as RTCSdpType,
          sdp: desc.sdp,
        });
      },
      addStream: (wrapped) => {
        const raw = wrapped.raw as MediaStream;
        for (const track of raw.getTracks()) {
          pc.addTrack(track, raw);
        }
      },
      getStatsSummary: async () => {
        try {
          const report = await pc.getStats();
          let rttMs: number | null = null;
          let packetsLost = 0;
          report.forEach((stat) => {
            if (stat.type === "candidate-pair" && stat.state === "succeeded") {
              if (typeof stat.currentRoundTripTime === "number") {
                rttMs = Math.round(stat.currentRoundTripTime * 1000);
              }
            }
            if (stat.type === "inbound-rtp" && typeof stat.packetsLost === "number") {
              packetsLost += stat.packetsLost;
            }
          });
          return { rttMs, packetsLost };
        } catch {
          return { rttMs: null, packetsLost: 0 };
        }
      },
      close: () => {
        try {
          if (typeof pc.getSenders === "function") {
            for (const sender of pc.getSenders()) {
              sender.track?.stop();
            }
          }
          if (typeof pc.getReceivers === "function") {
            for (const receiver of pc.getReceivers()) {
              receiver.track?.stop();
            }
          }
        } catch {
          // Ignore sender/receiver cleanup errors on closing connections
        }
        pc.close();
      },
    };
  },
};
