import * as ImagePicker from "expo-image-picker";
import { Camera, ChevronDown, Globe } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { CountryPickerModal } from "@/components/ui/Pickers";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { SettingsHeader } from "@/components/ui/SettingsHeader";
import { useUpdateProfileMutation } from "@/hooks/useSaveraQueries";
import { ApiError } from "@/services/apiClient";
import { userApi } from "@/services/userApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import { notifyMessage } from "@/utils/dialogs";

export default function EditProfileScreen() {
  const theme = useSaveraTheme();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const updateProfile = useUpdateProfileMutation();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [country, setCountry] = useState(user?.country ?? "Indonesia");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleChangeAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notifyMessage("Permission Required", "Allow photo access to update your profile picture.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets[0]) return;

    setUploadingAvatar(true);
    try {
      const asset = picked.assets[0];
      const updated = await userApi.uploadAvatar(
        asset.uri,
        asset.mimeType ?? "image/jpeg",
        asset.fileName ?? "avatar.jpg"
      );
      await updateUser(updated);
      notifyMessage("Updated", "Your profile picture has been updated.");
    } catch (err) {
      notifyMessage("Upload Failed", err instanceof ApiError ? err.message : "Could not upload image.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    try {
      await updateProfile.mutateAsync({
        display_name: displayName.trim(),
        username: username.trim().toLowerCase(),
        country,
        bio: bio.trim(),
      });
      notifyMessage("Saved", "Your profile details have been updated.");
    } catch (err) {
      notifyMessage("Update Failed", err instanceof ApiError ? err.message : "Could not save profile.");
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top"]}>
      <SettingsHeader title="Account & Profile" subtitle="Manage how contacts see you" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarBox}>
          <Avatar name={displayName || "S"} uri={user?.avatar_url} size={88} />
          <SaveraButton
            label={uploadingAvatar ? "Uploading..." : "Change Photo"}
            variant="secondary"
            loading={uploadingAvatar}
            onPress={handleChangeAvatar}
            leftIcon={<Camera size={16} color={theme.colors.primary} />}
          />
        </View>

        <SaveraInput label="Display Name" value={displayName} onChangeText={setDisplayName} />
        <SaveraInput
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <View style={styles.fieldGap}>
          <SaveraText variant="caption" tone="secondary" style={styles.label}>
            Country
          </SaveraText>
          <Pressable
            onPress={() => setShowCountryModal(true)}
            style={[
              styles.selector,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Globe size={18} color={theme.colors.primary} />
              <SaveraText variant="bodyMedium">{country}</SaveraText>
            </View>
            <ChevronDown size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>

        <SaveraInput
          label="Bio"
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={300}
          placeholder="Tell friends about yourself..."
        />

        <SaveraButton
          label="Save Changes"
          onPress={handleSave}
          loading={updateProfile.isPending}
        />
      </ScrollView>

      <CountryPickerModal
        visible={showCountryModal}
        selectedCountry={country}
        onSelect={setCountry}
        onClose={() => setShowCountryModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 10 },
  avatarBox: { alignItems: "center", gap: 12, marginBottom: 12 },
  fieldGap: { marginBottom: 14 },
  label: { marginBottom: 6, fontWeight: "600" },
  selector: {
    minHeight: 52,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
