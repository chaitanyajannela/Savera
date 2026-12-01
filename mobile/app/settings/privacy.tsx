import { useRouter } from "expo-router";
import { ChevronRight, Trash2 } from "lucide-react-native";
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useUpdatePreferencesMutation } from "@/hooks/useSaveraQueries";
import { ApiError } from "@/services/apiClient";
import { userApi } from "@/services/userApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import { notifyMessage } from "@/utils/dialogs";

export default function PrivacySettingsScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const prefs = useAuthStore((s) => s.user?.preferences);
  const clearSession = useAuthStore((s) => s.clearSession);
  const updatePrefs = useUpdatePreferencesMutation();

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await userApi.deleteAccount(password || null);
      setShowDeleteModal(false);
      await clearSession();
      router.replace("/(auth)/welcome");
    } catch (err) {
      notifyMessage("Deletion Failed", err instanceof ApiError ? err.message : "Could not delete account.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Privacy & Security" subtitle="Control visibility, receipts & data" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <GlassCard style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Show online status</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Let confirmed contacts see when you are active
              </SaveraText>
            </View>
            <Switch
              value={prefs?.show_online_status ?? true}
              onValueChange={(val) => updatePrefs.mutate({ show_online_status: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Show last seen timestamp</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Visible only to your contacts
              </SaveraText>
            </View>
            <Switch
              value={prefs?.show_last_seen ?? true}
              onValueChange={(val) => updatePrefs.mutate({ show_last_seen: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <SaveraText variant="bodySemi">Read receipts</SaveraText>
              <SaveraText variant="caption" tone="secondary">
                Share when you have read private messages
              </SaveraText>
            </View>
            <Switch
              value={prefs?.read_receipts_enabled ?? true}
              onValueChange={(val) => updatePrefs.mutate({ read_receipts_enabled: val })}
              trackColor={{ true: theme.colors.primary, false: theme.colors.surfaceMuted }}
            />
          </View>
        </GlassCard>

        <Pressable
          onPress={() => router.push("/settings/blocked-users")}
          style={[
            styles.navRow,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <SaveraText variant="bodySemi">Blocked Users</SaveraText>
          <ChevronRight size={18} color={theme.colors.textSecondary} />
        </Pressable>

        <View style={styles.dangerZone}>
          <SaveraText variant="caption" tone="coral">
            DANGER ZONE
          </SaveraText>
          <SaveraButton
            label="Delete My SAVERA Account"
            variant="danger"
            onPress={() => setShowDeleteModal(true)}
            leftIcon={<Trash2 size={18} color="#FFFFFF" />}
          />
        </View>
      </ScrollView>

      <Modal visible={showDeleteModal} transparent animationType="fade" onRequestClose={() => setShowDeleteModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg }]}>
            <SaveraText variant="h2" tone="coral">
              Delete Account Permanently
            </SaveraText>
            <SaveraText variant="caption" tone="secondary">
              This will permanently anonymize your personal data, revoke all devices, and sign you out. Enter your password to confirm.
            </SaveraText>
            <SaveraInput
              label="Account Password"
              value={password}
              onChangeText={setPassword}
              isPassword
              placeholder="Enter current password"
            />
            <View style={{ gap: 10 }}>
              <SaveraButton
                label="Confirm Permanent Deletion"
                variant="danger"
                loading={deleting}
                onPress={handleDeleteAccount}
              />
              <SaveraButton
                label="Cancel"
                variant="secondary"
                onPress={() => setShowDeleteModal(false)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  card: { padding: 16, gap: 16 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderWidth: 1,
  },
  dangerZone: { marginTop: 12, gap: 10 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(17, 18, 26, 0.72)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: { padding: 20, gap: 14 },
});
