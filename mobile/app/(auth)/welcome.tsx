import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  Globe2,
  Languages,
  MessageSquare,
  Mic,
  ShieldCheck,
} from "lucide-react-native";
import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DemoProfilesCard } from "@/components/auth/DemoProfilesCard";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { TranslationIndicator } from "@/components/ui/TranslationIndicator";
import { useSaveraTheme } from "@/theme";

export default function WelcomeScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.brandHeader}>
          <View style={[styles.logoDot, { backgroundColor: theme.colors.primary }]} />
          <SaveraText variant="h2" style={styles.wordmark}>
            SAVERA
          </SaveraText>
          <View style={[styles.tagChip, { backgroundColor: theme.colors.primarySoft }]}>
            <SaveraText variant="meta" tone="accent">
              PRIVATE VOICE & CHAT
            </SaveraText>
          </View>
        </View>

        <LinearGradient
          colors={theme.gradients.heroDark}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroCard, { borderRadius: theme.radii.xl }]}
        >
          <TranslationIndicator
            sourceCode="en"
            targetCode="id"
            label="DESIGN PREVIEW • LIVE VOICE TRANSLATION"
            active
          />

          <View style={styles.dialogueStack}>
            <View style={[styles.bubbleA, { backgroundColor: "rgba(121, 92, 255, 0.28)" }]}>
              <SaveraText variant="meta" tone="onMidnight" style={styles.speakerMeta}>
                ENGLISH SPEAKER
              </SaveraText>
              <SaveraText variant="bodySemi" tone="onMidnight">
                "Hey! How was your day?"
              </SaveraText>
            </View>

            <View style={[styles.bubbleB, { backgroundColor: "rgba(130, 230, 193, 0.16)" }]}>
              <SaveraText variant="meta" tone="mint" style={styles.speakerMeta}>
                INDONESIAN FRIEND HEARS
              </SaveraText>
              <SaveraText variant="bodySemi" tone="onMidnight">
                "Hai! Bagaimana harimu?"
              </SaveraText>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.copySection}>
          <SaveraText variant="hero">
            Different Languages.{"\n"}One Conversation.
          </SaveraText>
          <SaveraText variant="body" tone="secondary" style={styles.subtitle}>
            Speak naturally in your native language during private chats, voice calls, and video calls. SAVERA bridges the gap in real time.
          </SaveraText>
        </View>

        <DemoProfilesCard />

        <View style={styles.actions}>
          <SaveraButton
            label="Create SAVERA Account"
            onPress={() => router.push("/(auth)/register")}
            rightIcon={<ArrowRight size={18} color="#FFFFFF" />}
          />
          <SaveraButton
            label="I already have an account"
            variant="secondary"
            onPress={() => router.push("/(auth)/login")}
          />
        </View>

        <View style={styles.featurePills}>
          <SaveraText variant="h3" style={styles.featuresHeading}>
            How SAVERA Works
          </SaveraText>
          <View
            style={[
              styles.featureRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Languages size={18} color={theme.colors.primary} />
            <View style={styles.featureText}>
              <SaveraText variant="bodySemi">AI Neural Chat Translation (Live)</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Automatic Lingua language detection & NLLB-200 EN ⇄ ID translation while preserving the original text, with tap-to-toggle Original, Copy, and Listen aloud.
              </SaveraText>
            </View>
          </View>
          <View
            style={[
              styles.featureRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <MessageSquare size={18} color={theme.colors.lavender} />
            <View style={styles.featureText}>
              <SaveraText variant="bodySemi">Real-Time Private Messaging</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                1:1 and private invited groups over WebSockets with voice notes, photos, videos, files, replies, edits, forwarding, emoji reactions & read receipts.
              </SaveraText>
            </View>
          </View>
          <View
            style={[
              styles.featureRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Mic size={18} color={theme.colors.coral} />
            <View style={styles.featureText}>
              <SaveraText variant="bodySemi">Live Voice & Video Call Modes (Phase 3–5)</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Designed for bidirectional live voice translation & synchronized subtitles across Voice Only, Voice + Subtitles, and Original Voice + Subtitles modes.
              </SaveraText>
            </View>
          </View>
          <View
            style={[
              styles.featureRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Globe2 size={18} color={theme.colors.primary} />
            <View style={styles.featureText}>
              <SaveraText variant="bodySemi">Honest Multilingual Rollout</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                English ⇄ Indonesian translation active now; Hindi, Telugu, Spanish, French, German, Japanese, Korean & Portuguese unlock after full testing.
              </SaveraText>
            </View>
          </View>
          <View
            style={[
              styles.featureRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <ShieldCheck size={18} color={theme.colors.mint} />
            <View style={styles.featureText}>
              <SaveraText variant="bodySemi">Private by Design</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                No public groups, feeds, or community discovery. Calls are never recorded by default, with full user privacy controls.
              </SaveraText>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: 22,
    paddingBottom: 32,
    gap: 22,
  },
  brandHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  wordmark: {
    letterSpacing: 1.5,
  },
  tagChip: {
    marginLeft: "auto",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroCard: {
    padding: 18,
    gap: 16,
  },
  dialogueStack: {
    gap: 10,
  },
  bubbleA: {
    padding: 14,
    borderRadius: 16,
    alignSelf: "flex-start",
    maxWidth: "88%",
  },
  bubbleB: {
    padding: 14,
    borderRadius: 16,
    alignSelf: "flex-end",
    maxWidth: "88%",
    borderWidth: 1,
    borderColor: "rgba(130, 230, 193, 0.3)",
  },
  speakerMeta: {
    fontSize: 10,
    marginBottom: 4,
  },
  copySection: {
    gap: 10,
  },
  subtitle: {
    lineHeight: 22,
  },
  featurePills: {
    gap: 10,
    marginTop: 4,
  },
  featuresHeading: {
    marginBottom: 2,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 13,
    borderWidth: 1,
    gap: 12,
  },
  featureText: {
    flex: 1,
    gap: 3,
  },
  actions: {
    gap: 12,
    marginTop: 4,
  },
});
