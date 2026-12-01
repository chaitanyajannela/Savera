import { useRouter } from "expo-router";
import {
  Bell,
  ChevronRight,
  Database,
  Edit3,
  Globe2,
  Languages,
  LogOut,
  Palette,
  Shield,
  Sparkles,
  UserX,
} from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguagePairBadge } from "@/components/ui/LanguagePairBadge";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { useMeQuery, useUpdateProfileMutation } from "@/hooks/useSaveraQueries";
import { authApi } from "@/services/authApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import type { OnlineStatus } from "@/types/api";
import { confirmAction } from "@/utils/dialogs";

export default function ProfileScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);

  useMeQuery();
  const updateProfile = useUpdateProfileMutation();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleStatusChange = (status: Extract<OnlineStatus, "online" | "away" | "offline">) => {
    updateProfile.mutate({ online_status: status });
  };

  const handleLogout = () => {
    confirmAction(
      "Sign Out",
      "Are you sure you want to sign out of SAVERA?",
      "Sign Out",
      async () => {
        setLoggingOut(true);
        try {
          await authApi.logout(refreshToken);
        } catch {
          // Proceed to clear local credentials even if offline
        } finally {
          await clearSession();
          setLoggingOut(false);
          router.replace("/(auth)/welcome");
        }
      }
    );
  };

  const settingsRows = [
    {
      title: "Account & Profile",
      subtitle: "Display name, username, country, bio & photo",
      Icon: Edit3,
      route: "/settings/edit-profile" as const,
    },
    {
      title: "Language Preferences",
      subtitle: "Native & preferred translation languages",
      Icon: Languages,
      route: "/settings/languages" as const,
    },
    {
      title: "AI Translation Modes",
      subtitle: "Voice, live subtitles, original audio & disclosure",
      Icon: Sparkles,
      route: "/settings/translation" as const,
    },
    {
      title: "Privacy & Security",
      subtitle: "Online visibility, receipts & account deletion",
      Icon: Shield,
      route: "/settings/privacy" as const,
    },
    {
      title: "Notifications",
      subtitle: "Messages, incoming calls & friend request alerts",
      Icon: Bell,
      route: "/settings/notifications" as const,
    },
    {
      title: "Appearance",
      subtitle: `Theme: ${user?.preferences.theme_mode ?? "system"}`,
      Icon: Palette,
      route: "/settings/appearance" as const,
    },
    {
      title: "Blocked Users",
      subtitle: "Manage blocked contacts",
      Icon: UserX,
      route: "/settings/blocked-users" as const,
    },
    {
      title: "Storage Management",
      subtitle: "Inspect & clear local cache",
      Icon: Database,
      route: "/settings/storage" as const,
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <SaveraText variant="h1">Profile</SaveraText>

        {/* User Profile Card */}
        <GlassCard style={styles.profileCard}>
          <View style={styles.profileTop}>
            <Avatar
              name={user?.display_name ?? "SAVERA"}
              uri={user?.avatar_url}
              size={72}
              status={user?.online_status ?? "online"}
              showStatusDot
            />
            <View style={{ flex: 1, gap: 4 }}>
              <SaveraText variant="h2">{user?.display_name ?? "Member"}</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                @{user?.username ?? "username"} • {user?.country ?? "Global"}
              </SaveraText>
              {user ? (
                <LanguagePairBadge
                  nativeCode={user.native_language}
                  targetCode={user.preferred_translation_language}
                />
              ) : null}
            </View>
          </View>

          {user?.bio ? (
            <SaveraText variant="body" tone="secondary" style={styles.bio}>
              {user.bio}
            </SaveraText>
          ) : null}

          <View style={styles.statusRow}>
            <Globe2 size={14} color={theme.colors.textSecondary} />
            <SaveraText variant="caption" tone="secondary" style={{ marginRight: 6 }}>
              Status:
            </SaveraText>
            {(["online", "away", "offline"] as const).map((statusOption) => {
              const active = user?.online_status === statusOption;
              return (
                <Pressable
                  key={statusOption}
                  onPress={() => handleStatusChange(statusOption)}
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                      borderColor: active ? theme.colors.primary : "transparent",
                    },
                  ]}
                >
                  <SaveraText variant="meta" tone={active ? "accent" : "secondary"}>
                    {statusOption.toUpperCase()}
                  </SaveraText>
                </Pressable>
              );
            })}
          </View>
        </GlassCard>

        {/* Settings Navigation List */}
        <View style={styles.settingsList}>
          {settingsRows.map((row) => {
            const IconComponent = row.Icon;
            return (
              <Pressable
                key={row.route}
                onPress={() => router.push(row.route)}
                style={[
                  styles.settingRow,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <View style={[styles.settingIcon, { backgroundColor: theme.colors.primarySoft }]}>
                  <IconComponent size={18} color={theme.colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <SaveraText variant="bodySemi">{row.title}</SaveraText>
                  <SaveraText variant="caption" tone="secondary">
                    {row.subtitle}
                  </SaveraText>
                </View>
                <ChevronRight size={18} color={theme.colors.textSecondary} />
              </Pressable>
            );
          })}
        </View>

        <SaveraButton
          label="Sign Out"
          variant="secondary"
          loading={loggingOut}
          onPress={handleLogout}
          leftIcon={<LogOut size={18} color={theme.colors.coral} />}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 32, gap: 18 },
  profileCard: { gap: 14, padding: 18 },
  profileTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  bio: { lineHeight: 20 },
  statusRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  settingsList: { gap: 10 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderWidth: 1,
    gap: 12,
  },
  settingIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
