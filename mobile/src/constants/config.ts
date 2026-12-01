import Constants from "expo-constants";
import { Platform } from "react-native";

function resolveDefaultApiUrl(): string {
  const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
  if (extra?.apiBaseUrl) {
    return extra.apiBaseUrl;
  }
  if (Platform.OS === "android") {
    return "http://10.0.2.2:8000/api/v1";
  }
  return "http://localhost:8000/api/v1";
}

export const APP_CONFIG = {
  appName: "SAVERA",
  tagline: "Different Languages. One Conversation.",
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? resolveDefaultApiUrl(),
  apiRootUrl: (process.env.EXPO_PUBLIC_API_BASE_URL ?? resolveDefaultApiUrl()).replace(/\/api\/v1$/, ""),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
  googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "",
} as const;
