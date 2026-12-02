import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { Phone, PhoneOff, Sparkles, Video } from "lucide-react-native";
import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";

import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { Avatar } from "@/components/ui/Avatar";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { SaveraText } from "@/components/ui/SaveraText";
import { callingApi } from "@/services/callingApi";
import { callTranslationStateSync } from "@/services/callLifecycleHelpers";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useCallStore } from "@/store/callStore";
import { useSaveraTheme } from "@/theme";
import { triggerLightHaptic } from "@/utils/haptics";

export function IncomingCallOverlay() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const incomingCall = useCallStore((s) => s.incomingCall);
  const currentUser = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const [busy, setBusy] = useState(false);

  if (!incomingCall) {
    return null;
  }

  const peer = incomingCall.peer;
  const callerName = peer?.display_name ?? "SAVERA Contact";
  const isVideo = incomingCall.call_type === "video";

  const handleAccept = async () => {
    if (busy || !currentUser || !accessToken) return;
    setBusy(true);
    triggerLightHaptic();
    try {
      const active = await callingApi.acceptCall(incomingCall.id);
      await callTranslationStateSync.acceptAndEnter(active, currentUser.id, accessToken);
      router.push(`/call/${active.id}` as Href);
    } catch {
      useCallStore.getState().setIncomingCall(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    if (busy) return;
    setBusy(true);
    triggerLightHaptic();
    try {
      await callingApi.endCall(incomingCall.id, "rejected");
    } catch {
      // Clear local invite even if already expired
    } finally {
      useCallStore.getState().setIncomingCall(null);
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => void handleDecline()}>
      <View style={styles.backdrop}>
        <LinearGradient
          colors={theme.gradients.heroDark}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.card, { borderRadius: theme.radii.xl }]}
        >
          <View style={styles.topPill}>
            <Sparkles size={13} color={theme.colors.mint} />
            <SaveraText variant="meta" tone="mint">
              {isVideo ? "INCOMING VIDEO CALL • AI READY" : "INCOMING VOICE CALL • AI READY"}
            </SaveraText>
          </View>

          <Avatar
            name={callerName}
            uri={resolveMediaUrl(peer?.avatar_url)}
            size={84}
            status="in_call"
            showStatusDot
          />

          <View style={styles.callerMeta}>
            <SaveraText variant="h1" tone="onMidnight" style={styles.centerText}>
              {callerName}
            </SaveraText>
            {peer ? (
              <LanguagePairBadge
                nativeCode={peer.native_language}
                targetCode={currentUser?.native_language ?? "id"}
              />
            ) : null}
          </View>

          <AnimatedWaveform active barCount={9} height={26} color={theme.colors.mint} />

          <SaveraText variant="caption" style={styles.privacyNote}>
            Calls are never recorded by default. You control translation live on call.
          </SaveraText>

          <View style={styles.actionsRow}>
            <Pressable
              disabled={busy}
              onPress={() => {
                void handleDecline();
              }}
              style={[styles.circleBtn, { backgroundColor: theme.colors.coral }]}
              accessibilityLabel="Decline incoming call"
            >
              <PhoneOff size={24} color="#FFFFFF" />
              <SaveraText variant="meta" tone="onMidnight">
                Decline
              </SaveraText>
            </Pressable>

            <Pressable
              disabled={busy}
              onPress={() => {
                void handleAccept();
              }}
              style={[styles.circleBtn, { backgroundColor: "#1FA971" }]}
              accessibilityLabel="Accept incoming call"
            >
              {isVideo ? <Video size={24} color="#FFFFFF" /> : <Phone size={24} color="#FFFFFF" />}
              <SaveraText variant="meta" tone="onMidnight">
                Accept
              </SaveraText>
            </Pressable>
          </View>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 11, 18, 0.78)",
    justifyContent: "center",
    alignItems: "center",
    padding: 22,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    padding: 24,
    alignItems: "center",
    gap: 16,
    borderWidth: 1,
    borderColor: "rgba(183, 165, 255, 0.35)",
  },
  topPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(130, 230, 193, 0.14)",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  callerMeta: {
    alignItems: "center",
    gap: 8,
  },
  centerText: {
    textAlign: "center",
  },
  privacyNote: {
    color: "#CFCDEE",
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    width: "100%",
    marginTop: 6,
  },
  circleBtn: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
});
