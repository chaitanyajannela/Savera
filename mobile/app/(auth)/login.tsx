import { useRouter } from "expo-router";
import { ArrowLeft, KeyRound, Mail } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DemoProfilesCard } from "@/components/auth/DemoProfilesCard";
import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { useLanguagesQuery } from "@/hooks/useSaveraQueries";
import { ApiError } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";
import { notifyMessage } from "@/utils/dialogs";

export default function LoginScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const { data: langConfig } = useLanguagesQuery();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg("Enter your email/username and password.");
      return;
    }

    setLoading(true);
    try {
      const result = await authApi.login(identifier.trim(), password);
      await setSession(result);
      if (result.email_verification_required) {
        router.replace({
          pathname: "/(auth)/verify-email",
          params: { email: result.user.email },
        });
      } else {
        router.replace("/(tabs)/home");
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Sign in failed. Try again.";
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGooglePress = () => {
    if (!langConfig?.google_oauth_enabled) {
      notifyMessage(
        "Google Sign-In Setup Required",
        "Google OAuth client IDs are not configured on this backend yet. Sign in with your SAVERA email and password or configure GOOGLE_OAUTH_CLIENT_IDS in .env."
      );
      return;
    }
    notifyMessage(
      "Google Sign-In",
      "Configure EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID in the mobile build to launch the native Google credential picker."
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable
          onPress={() => router.back()}
          style={styles.backRow}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={theme.colors.textPrimary} />
          <SaveraText variant="bodyMedium">Back</SaveraText>
        </Pressable>

        <View style={styles.header}>
          <SaveraText variant="hero">Welcome back</SaveraText>
          <SaveraText variant="body" tone="secondary">
            Sign in to continue your private bilingual conversations.
          </SaveraText>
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

        <View style={styles.form}>
          <SaveraInput
            label="Email or Username"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="arya@example.com or arya_dev"
            leftIcon={<Mail size={18} color={theme.colors.textSecondary} />}
          />
          <SaveraInput
            label="Password"
            value={password}
            onChangeText={setPassword}
            isPassword
            placeholder="Enter your password"
            leftIcon={<KeyRound size={18} color={theme.colors.textSecondary} />}
          />

          <Pressable
            onPress={() => router.push("/(auth)/forgot-password")}
            style={styles.forgotLink}
          >
            <SaveraText variant="caption" tone="accent">
              Forgot password?
            </SaveraText>
          </Pressable>

          <SaveraButton label="Sign In" onPress={handleLogin} loading={loading} />

          <View style={styles.dividerRow}>
            <View style={[styles.line, { backgroundColor: theme.colors.border }]} />
            <SaveraText variant="caption" tone="secondary">
              OR
            </SaveraText>
            <View style={[styles.line, { backgroundColor: theme.colors.border }]} />
          </View>

          <SaveraButton
            label="Continue with Google"
            variant="secondary"
            onPress={handleGooglePress}
          />
        </View>

        <View style={styles.demoWrap}>
          <DemoProfilesCard compact />
        </View>

        <View style={styles.footer}>
          <SaveraText variant="caption" tone="secondary">
            New to SAVERA?{" "}
          </SaveraText>
          <Pressable onPress={() => router.replace("/(auth)/register")}>
            <SaveraText variant="caption" tone="accent">
              Create an account
            </SaveraText>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, paddingBottom: 32 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 22 },
  header: { gap: 8, marginBottom: 24 },
  errorBanner: {
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 16,
  },
  form: { gap: 4 },
  forgotLink: { alignSelf: "flex-end", marginBottom: 18 },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 16,
  },
  line: { flex: 1, height: 1 },
  demoWrap: { marginTop: 18 },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 24,
  },
});
