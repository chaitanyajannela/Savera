import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle2, MailCheck } from "lucide-react-native";
import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { ApiError } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { useAuthStore } from "@/store/authStore";
import { useSaveraTheme } from "@/theme";

export default function VerifyEmailScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  const [email, setEmail] = useState(params.email ?? user?.email ?? "");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVerify = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!email.trim() || code.trim().length < 6) {
      setErrorMsg("Enter your email and the 6-digit verification code.");
      return;
    }

    setLoading(true);
    try {
      const updatedUser = await authApi.verifyEmail(email.trim(), code.trim());
      if (user) {
        await updateUser(updatedUser);
      }
      setStatusMsg("Email verified!");
      router.replace(user ? "/(tabs)/home" : "/(auth)/login");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Verification failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!email.trim()) {
      setErrorMsg("Enter your email address first.");
      return;
    }
    setResending(true);
    try {
      const res = await authApi.resendVerification(email.trim());
      setStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Could not resend verification code.");
    } finally {
      setResending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
          <MailCheck size={32} color={theme.colors.primary} />
        </View>

        <SaveraText variant="hero" style={styles.title}>
          Verify your email
        </SaveraText>
        <SaveraText variant="body" tone="secondary" style={styles.subtitle}>
          Enter the 6-digit code sent to your email address to secure your SAVERA account.
        </SaveraText>

        {errorMsg ? (
          <View style={[styles.banner, { borderColor: theme.colors.coral, backgroundColor: "rgba(255,120,107,0.12)" }]}>
            <SaveraText variant="caption" tone="coral">
              {errorMsg}
            </SaveraText>
          </View>
        ) : null}

        {statusMsg ? (
          <View style={[styles.banner, { borderColor: theme.colors.mint, backgroundColor: "rgba(130,230,193,0.14)" }]}>
            <SaveraText variant="caption" tone="mint">
              {statusMsg}
            </SaveraText>
          </View>
        ) : null}

        <SaveraInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <SaveraInput
          label="Verification Code"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="6-digit code"
        />

        <View style={styles.actions}>
          <SaveraButton
            label="Verify Email"
            onPress={handleVerify}
            loading={loading}
            leftIcon={<CheckCircle2 size={18} color="#FFFFFF" />}
          />
          <SaveraButton
            label="Resend Verification Code"
            variant="secondary"
            onPress={handleResend}
            loading={resending}
          />
          {user ? (
            <SaveraButton
              label="Continue to SAVERA"
              variant="ghost"
              onPress={() => router.replace("/(tabs)/home")}
            />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, paddingTop: 40 },
  iconBox: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  title: { marginBottom: 8 },
  subtitle: { marginBottom: 22 },
  banner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  actions: { gap: 12, marginTop: 8 },
});
