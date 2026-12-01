import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react-native";
import React from "react";
import { StyleSheet, View } from "react-native";

import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";

export function LoadingState({ message = "Syncing with SAVERA..." }: { message?: string }) {
  const theme = useSaveraTheme();
  return (
    <View style={[styles.centerBox, { backgroundColor: theme.colors.surfaceElevated, borderRadius: theme.radii.lg, borderColor: theme.colors.border }]}>
      <AnimatedWaveform active barCount={9} height={32} />
      <SaveraText variant="bodyMedium" tone="secondary" style={styles.titleSpacer}>
        {message}
      </SaveraText>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useSaveraTheme();
  return (
    <View
      style={[
        styles.centerBox,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
        },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: theme.colors.primarySoft }]}>{icon}</View>
      <SaveraText variant="h3" style={styles.titleSpacer}>
        {title}
      </SaveraText>
      <SaveraText variant="caption" tone="secondary" style={styles.desc}>
        {description}
      </SaveraText>
      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <SaveraButton label={actionLabel} onPress={onAction} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry: () => void;
}) {
  const theme = useSaveraTheme();
  return (
    <View
      style={[
        styles.centerBox,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.coral,
          borderRadius: theme.radii.lg,
        },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: "rgba(255, 120, 107, 0.14)" }]}>
        <AlertTriangle size={24} color={theme.colors.coral} />
      </View>
      <SaveraText variant="h3" style={styles.titleSpacer}>
        {title}
      </SaveraText>
      <SaveraText variant="caption" tone="secondary" style={styles.desc}>
        {message}
      </SaveraText>
      <View style={styles.actionWrap}>
        <SaveraButton
          label="Try Again"
          onPress={onRetry}
          variant="secondary"
          leftIcon={<RefreshCw size={16} color={theme.colors.primary} />}
        />
      </View>
    </View>
  );
}

export function OfflineState({ onRetry }: { onRetry: () => void }) {
  const theme = useSaveraTheme();
  return (
    <View
      style={[
        styles.centerBox,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.warning,
          borderRadius: theme.radii.lg,
        },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: "rgba(245, 158, 11, 0.14)" }]}>
        <WifiOff size={24} color={theme.colors.warning} />
      </View>
      <SaveraText variant="h3" style={styles.titleSpacer}>
        You appear to be offline
      </SaveraText>
      <SaveraText variant="caption" tone="secondary" style={styles.desc}>
        SAVERA requires an active connection for live messaging, calls, and translation.
      </SaveraText>
      <View style={styles.actionWrap}>
        <SaveraButton label="Reconnect" onPress={onRetry} variant="secondary" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    padding: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  titleSpacer: {
    marginTop: 12,
    textAlign: "center",
  },
  desc: {
    marginTop: 6,
    textAlign: "center",
    maxWidth: 280,
  },
  actionWrap: {
    marginTop: 16,
  },
});
