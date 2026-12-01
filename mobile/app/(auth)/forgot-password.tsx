import { useRouter } from "expo-router";
import { ArrowLeft, KeyRound, Mail } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraInput } from "@/components/ui/SaveraInput";
import { SaveraText } from "@/components/ui/SaveraText";
import { ApiError } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { useSaveraTheme } from "@/theme";

export default function ForgotPasswordScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();

  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRequestReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg("Enter your registered email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase());
      setInfoMsg(res.message);
      setStep("reset");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Could not send recovery instructions.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!token.trim() || !newPassword) {
      setErrorMsg("Enter the recovery token and your new password.");
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.resetPassword(email.trim().toLowerCase(), token.trim(), newPassword);
      setInfoMsg(res.message);
      router.replace("/(auth)/login");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Password reset failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <ArrowLeft size={20} color={theme.colors.textPrimary} />
          <SaveraText variant="bodyMedium">Back</SaveraText>
        </Pressable>

        <SaveraText variant="hero" style={styles.title}>
          Recover password
        </SaveraText>
        <SaveraText variant="body" tone="secondary" style={styles.subtitle}>
          {step === "request"
            ? "We will send a single-use password recovery token to your email."
            : "Enter the token from your email along with a strong new password."}
        </SaveraText>

        {errorMsg ? (
          <View style={[styles.banner, { borderColor: theme.colors.coral, backgroundColor: "rgba(255,120,107,0.12)" }]}>
            <SaveraText variant="caption" tone="coral">
              {errorMsg}
            </SaveraText>
          </View>
        ) : null}

        {infoMsg ? (
          <View style={[styles.banner, { borderColor: theme.colors.mint, backgroundColor: "rgba(130,230,193,0.14)" }]}>
            <SaveraText variant="caption" tone="mint">
              {infoMsg}
            </SaveraText>
          </View>
        ) : null}

        <SaveraInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          editable={step === "request"}
          leftIcon={<Mail size={18} color={theme.colors.textSecondary} />}
        />

        {step === "reset" ? (
          <>
            <SaveraInput
              label="Recovery Token"
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
              placeholder="Paste token from email"
            />
            <SaveraInput
              label="New Password"
              value={newPassword}
              onChangeText={setNewPassword}
              isPassword
              placeholder="Minimum 8 chars with letters & numbers"
              leftIcon={<KeyRound size={18} color={theme.colors.textSecondary} />}
            />
          </>
        ) : null}

        <View style={styles.actions}>
          {step === "request" ? (
            <>
              <SaveraButton label="Send Recovery Token" onPress={handleRequestReset} loading={loading} />
              <SaveraButton
                label="I already have a token"
                variant="secondary"
                onPress={() => setStep("reset")}
              />
            </>
          ) : (
            <>
              <SaveraButton label="Reset Password" onPress={handleConfirmReset} loading={loading} />
              <SaveraButton
                label="Use a different email"
                variant="ghost"
                onPress={() => setStep("request")}
              />
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, paddingBottom: 32 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 20 },
  title: { marginBottom: 8 },
  subtitle: { marginBottom: 22 },
  banner: { padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 16 },
  actions: { gap: 12, marginTop: 8 },
});
