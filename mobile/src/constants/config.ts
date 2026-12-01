import Constants from "expo-constants";
import { Platform } from "react-native";

function resolveDefaultApiUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.location.port === "8000") {
      return `${window.location.origin}/api/v1`;
    }
    const host = window.location.hostname || "127.0.0.1";
    return `http://${host}:8000/api/v1`;
  }

  const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
  if (extra?.apiBaseUrl) {
    return extra.apiBaseUrl;
  }
  if (Platform.OS === "android") {
    return "http://10.0.2.2:8000/api/v1";
  }
  return "http://127.0.0.1:8000/api/v1";
}

const resolvedApiBaseUrl =
  Platform.OS === "web" && typeof window !== "undefined" && window.location.port === "8000"
    ? `${window.location.origin}/api/v1`
    : process.env.EXPO_PUBLIC_API_BASE_URL || resolveDefaultApiUrl();

export const APP_CONFIG = {
  appName: "SAVERA",
  tagline: "Different Languages. One Conversation.",
  apiBaseUrl: resolvedApiBaseUrl,
  apiRootUrl: resolvedApiBaseUrl.replace(/\/api\/v1$/, ""),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
  googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "",
} as const;
