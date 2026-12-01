import { useRouter } from "expo-router";
import { ArrowRight, Sparkles } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { SaveraText } from "@/components/ui/SaveraText";
import { getLanguageDisplay } from "@/constants/languages";
import { ApiError } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import type { DemoProfileOption } from "@/types/api";
import { triggerSelectionHaptic } from "@/utils/haptics";

interface DemoProfilesCardProps {
  compact?: boolean;
}

export function DemoProfilesCard({ compact = false }: DemoProfilesCardProps) {
  const theme = useSaveraTheme();
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);

  const [profiles, setProfiles] = useState<DemoProfileOption[]>([]);
  const [signingInUsername, setSigningInUsername] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    authApi
      .getDemoProfiles()
      .then((list) => {
        if (active && Array.isArray(list)) {
          setProfiles(list);
        }
      })
      .catch(() => {
        // Hidden cleanly when disabled or offline
      });
    return () => {
      active = false;
    };
  }, []);

  if (profiles.length === 0) {
    return null;
  }

  const handleDemoSignIn = async (profile: DemoProfileOption) => {
    triggerSelectionHaptic();
    setErrorMsg(null);
    setSigningInUsername(profile.username);
    try {
      const result = await authApi.login(profile.username, profile.password);
      await setSession(result);
      router.replace("/(tabs)/home");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Demo profile login failed. Verify the backend server is running."
      );
    } finally {
      setSigningInUsername(null);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.isDark
            ? "rgba(121, 92, 255, 0.14)"
            : "rgba(121, 92, 255, 0.08)",
          borderColor: "rgba(183, 165, 255, 0.45)",
          borderRadius: theme.radii.lg,
          padding: compact ? 14 : 16,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Sparkles size={16} color={theme.colors.primary} />
        <SaveraText variant="bodySemi">
          Instant Demo Profiles
        </SaveraText>
        <View style={[styles.badge, { backgroundColor: theme.colors.primarySoft }]}>
          <SaveraText variant="meta" tone="accent">
            1-TAP TRY
          </SaveraText>
        </View>
      </View>

      {!compact ? (
        <SaveraText variant="caption" tone="secondary">
          Sign right in as either speaker — pre-loaded with a live English ⇄ Indonesian conversation translated by NLLB-200. Open each in separate tabs to chat real time!
        </SaveraText>
      ) : null}

      {errorMsg ? (
        <SaveraText variant="caption" tone="coral">
          {errorMsg}
        </SaveraText>
      ) : null}

      <View style={styles.profileList}>
        {profiles.map((profile) => {
          const native = getLanguageDisplay(profile.native_language);
          const target = getLanguageDisplay(profile.preferred_translation_language);
          const isLoading = signingInUsername === profile.username;
          return (
            <Pressable
              key={profile.username}
              disabled={Boolean(signingInUsername)}
              onPress={() => {
                void handleDemoSignIn(profile);
              }}
              style={[
                styles.profileRow,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                  opacity: signingInUsername && !isLoading ? 0.65 : 1,
                },
              ]}
              accessibilityLabel={`Sign in as demo user ${profile.display_name}`}
            >
              <Avatar name={profile.display_name} size={40} status="online" showStatusDot />
              <View style={styles.profileMeta}>
                <SaveraText variant="bodySemi" numberOfLines={1}>
                  {`${native.flag_emoji} ${profile.display_name}`}
                </SaveraText>
                <SaveraText variant="meta" tone="secondary" numberOfLines={1}>
                  {`@${profile.username} • ${native.name} → ${target.name}`}
                </SaveraText>
              </View>
              {isLoading ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <ArrowRight size={17} color={theme.colors.primary} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  badge: {
    marginLeft: "auto",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  profileList: {
    gap: 8,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderWidth: 1,
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
});
