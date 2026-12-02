import React from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { RTCView, type MediaStream as RNMediaStream } from "react-native-webrtc";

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
  style,
}: VideoStreamViewProps) {
  const raw = stream?.raw as RNMediaStream | undefined;
  const streamUrl = raw && typeof raw.toURL === "function" ? raw.toURL() : "";
  if (!streamUrl) {
    return <View style={style} />;
  }
  return (
    <RTCView
      streamURL={streamUrl}
      mirror={mirror}
      objectFit="cover"
      style={style}
    />
  );
}
