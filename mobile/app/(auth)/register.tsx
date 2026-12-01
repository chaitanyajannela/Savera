import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { ArrowLeft, Camera, ChevronDown, Globe, Languages, Mail, User } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { CountryPickerModal, LanguagePickerModal } from "@/components/ui/Pickers";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { FALLBACK_LANGUAGES, getLanguageDisplay } from "@/constants/languages";
import { useLanguagesQuery } from "@/hooks/useSaveraQueries";
import { ApiError } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { userApi } from "@/services/userApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";

export default function RegisterScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const updateUser = useAuthStore((s) => s.updateUser);
  const { data: langResponse } = useLanguagesQuery();
  const languages = langResponse?.languages ?? FALLBACK_LANGUAGES;

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("Indonesia");
  const [nativeLanguage, setNativeLanguage] = useState("id");
  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [bio, setBio] = useState("");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [avatarMime, setAvatarMime] = useState("image/jpeg");

  const [showCountryModal, setShowCountryModal] = useState(false);
  const [pickingLangTarget, setPickingLangTarget] = useState<"native" | "preferred" | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMsg("Photo permission is required to choose a profile picture.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!picked.canceled && picked.assets[0]) {
      setAvatarUri(picked.assets[0].uri);
      setAvatarMime(picked.assets[0].mimeType ?? "image/jpeg");
    }
  };

  const handleRegister = async () => {
    setErrorMsg(null);
    if (!displayName.trim() || !username.trim() || !email.trim() || !password) {
      setErrorMsg("Display name, username, email, and password are required.");
      return;
    }

    setLoading(true);
    try {
      const auth = await authApi.register({
        display_name: displayName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
        country,
        native_language: nativeLanguage,
        preferred_translation_language: preferredLanguage,
        bio: bio.trim() || undefined,
      });
      await setSession(auth);

      if (avatarUri) {
        try {
          const updated = await userApi.uploadAvatar(avatarUri, avatarMime);
          await updateUser(updated);
        } catch {
          // Account creation succeeded; avatar can be retried in Profile Settings
        }
      }

      router.replace({
        pathname: "/(auth)/verify-email",
        params: { email: auth.user.email },
      });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Could not create account.");
    } finally {
      setLoading(false);
    }
  };

  const nativeDisplay = getLanguageDisplay(nativeLanguage, languages);
  const preferredDisplay = getLanguageDisplay(preferredLanguage, languages);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <ArrowLeft size={20} color={theme.colors.textPrimary} />
          <SaveraText variant="bodyMedium">Back</SaveraText>
        </Pressable>

        <View style={styles.header}>
          <SaveraText variant="hero">Create your profile</SaveraText>
          <SaveraText variant="body" tone="secondary">
            Set your native and preferred translation languages so friends hear you in their language.
          </SaveraText>
        </View>

        <View style={styles.avatarRow}>
          <Pressable onPress={pickAvatar} style={styles.avatarTrigger} accessibilityLabel="Choose profile picture">
            <Avatar name={displayName || "Savera"} uri={avatarUri} size={76} />
            <View style={[styles.cameraBadge, { backgroundColor: theme.colors.primary }]}>
              <Camera size={14} color="#FFFFFF" />
            </View>
          </Pressable>
          <View style={styles.avatarCopy}>
            <SaveraText variant="bodySemi">Profile Picture</SaveraText>
            <SaveraText variant="caption" tone="secondary">
              Optional — PNG, JPEG, or WEBP up to 5 MB.
            </SaveraText>
          </View>
        </View>

        {errorMsg ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: "rgba(255, 120, 107, 0.14)", borderColor: theme.colors.coral },
            ]}
          >
            <SaveraText variant="caption" tone="coral">
              {errorMsg}
            </SaveraText>
          </View>
        ) : null}

        <SaveraInput
          label="Display Name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Arya Pratama"
          leftIcon={<User size={18} color={theme.colors.textSecondary} />}
        />

        <SaveraInput
          label="Unique Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="arya_pratama"
          helperText="3-32 chars: lowercase letters, numbers, underscores"
        />

        <SaveraInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="arya@example.com"
          leftIcon={<Mail size={18} color={theme.colors.textSecondary} />}
        />

        <SaveraInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          isPassword
          placeholder="Minimum 8 chars with letters & numbers"
        />

        <View style={styles.selectorGroup}>
          <SaveraText variant="caption" tone="secondary" style={styles.selectorLabel}>
            Country
          </SaveraText>
          <Pressable
            onPress={() => setShowCountryModal(true)}
            style={[
              styles.selectorButton,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <View style={styles.selectorLeft}>
              <Globe size={18} color={theme.colors.primary} />
              <SaveraText variant="bodyMedium">{country}</SaveraText>
            </View>
            <ChevronDown size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.langPairRow}>
          <View style={styles.langCol}>
            <SaveraText variant="caption" tone="secondary" style={styles.selectorLabel}>
              Native Language
            </SaveraText>
            <Pressable
              onPress={() => setPickingLangTarget("native")}
              style={[
                styles.selectorButton,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <SaveraText variant="bodyMedium" numberOfLines={1}>
                {`${nativeDisplay.flag_emoji} ${nativeDisplay.name}`}
              </SaveraText>
              <ChevronDown size={16} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.langCol}>
            <SaveraText variant="caption" tone="secondary" style={styles.selectorLabel}>
              Translate Incoming To
            </SaveraText>
            <Pressable
              onPress={() => setPickingLangTarget("preferred")}
              style={[
                styles.selectorButton,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <SaveraText variant="bodyMedium" numberOfLines={1}>
                {`${preferredDisplay.flag_emoji} ${preferredDisplay.name}`}
              </SaveraText>
              <ChevronDown size={16} color={theme.colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.langNotice,
            { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
          ]}
        >
          <Languages size={16} color={theme.colors.primary} />
          <SaveraText variant="caption" tone="accent" style={{ flex: 1 }}>
            You can change your language preferences anytime in Profile Settings.
          </SaveraText>
        </View>

        <SaveraInput
          label="Bio (Optional)"
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={300}
          placeholder="Say hello in your own words..."
        />

        <SaveraButton label="Create Account" onPress={handleRegister} loading={loading} />

        <View style={styles.footer}>
          <SaveraText variant="caption" tone="secondary">
            Already registered?{" "}
          </SaveraText>
          <Pressable onPress={() => router.replace("/(auth)/login")}>
            <SaveraText variant="caption" tone="accent">
              Sign In
            </SaveraText>
          </Pressable>
        </View>
      </ScrollView>

      <CountryPickerModal
        visible={showCountryModal}
        selectedCountry={country}
        onSelect={setCountry}
        onClose={() => setShowCountryModal(false)}
      />

      <LanguagePickerModal
        visible={pickingLangTarget !== null}
        title={pickingLangTarget === "native" ? "Select Native Language" : "Preferred Translation Language"}
        selectedCode={pickingLangTarget === "native" ? nativeLanguage : preferredLanguage}
        languages={languages}
        onSelect={(code) => {
          if (pickingLangTarget === "native") setNativeLanguage(code);
          else setPreferredLanguage(code);
        }}
        onClose={() => setPickingLangTarget(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, paddingBottom: 42 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 18 },
  header: { gap: 8, marginBottom: 20 },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 20 },
  avatarTrigger: { position: "relative" },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  avatarCopy: { flex: 1, gap: 2 },
  errorBanner: {
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 16,
  },
  selectorGroup: { marginBottom: 14 },
  selectorLabel: { marginBottom: 6, fontWeight: "600" },
  selectorButton: {
    minHeight: 52,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectorLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  langPairRow: { flexDirection: "row", gap: 12, marginBottom: 12 },
  langCol: { flex: 1 },
  langNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    marginBottom: 16,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 22,
  },
});
