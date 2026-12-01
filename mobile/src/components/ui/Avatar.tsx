import React from "react";
import { Image, StyleSheet, View } from "react-native";

import { SaveraText } from "@/components/ui/SaveraText";
import { APP_CONFIG } from "@/constants/config";
import { useSaveraTheme } from "@/theme";
import type { OnlineStatus } from "@/types/api";

interface AvatarProps {
  name: string;
  uri?: string | null;
  size?: number;
  status?: OnlineStatus;
  showStatusDot?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({
  name,
  uri,
  size = 48,
  status = "offline",
  showStatusDot = false,
}: AvatarProps) {
  const theme = useSaveraTheme();

  const resolvedUri = uri
    ? uri.startsWith("http") || uri.startsWith("file://") || uri.startsWith("content://")
      ? uri
      : `${APP_CONFIG.apiRootUrl}${uri}`
    : null;

  const statusColor =
    status === "online"
      ? theme.colors.mint
      : status === "in_call"
      ? theme.colors.primary
      : status === "away"
      ? theme.colors.warning
      : theme.colors.textSecondary;

  const dotSize = Math.max(10, Math.round(size * 0.25));

  return (
    <View style={{ width: size, height: size }}>
      {resolvedUri ? (
        <Image
          source={{ uri: resolvedUri }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: theme.colors.surfaceMuted,
          }}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: theme.colors.primarySoft,
              borderColor: theme.colors.lavender,
            },
          ]}
        >
          <SaveraText
            variant={size >= 64 ? "h2" : "bodySemi"}
            tone="accent"
            style={{ fontSize: Math.max(13, Math.round(size * 0.34)) }}
          >
            {getInitials(name)}
          </SaveraText>
        </View>
      )}
      {showStatusDot ? (
        <View
          style={[
            styles.dot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: statusColor,
              borderColor: theme.colors.surface,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  dot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
});
