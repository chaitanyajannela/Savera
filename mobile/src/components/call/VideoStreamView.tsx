import React, { useEffect, useRef } from "react";
import { type StyleProp, type ViewStyle } from "react-native";

import type { CrossPlatformStream } from "@/services/rtcTypes";

interface VideoStreamViewProps {
  stream: CrossPlatformStream | null;
  mirror?: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function VideoStreamView({
  stream,
  mirror = false,
  muted = true,
  style,
}: VideoStreamViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream ? (stream.raw as MediaStream) : null;
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        transform: mirror ? "scaleX(-1)" : undefined,
        ...(typeof style === "object" && !Array.isArray(style) ? (style as object) : {}),
      }}
    />
  );
}
