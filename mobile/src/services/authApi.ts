import Constants from "expo-constants";
import { Platform } from "react-native";

import { apiRequest } from "@/services/apiClient";
import type {
  AuthResponse,
  DemoProfileOption,
  LanguageListResponse,
  UserProfile,
} from "@/types/api";

function getDeviceContext() {
  return {
    device_identifier: `${Platform.OS}-${Constants.sessionId}`,
    platform: Platform.OS === "ios" ? ("ios" as const) : Platform.OS === "web" ? ("web" as const) : ("android" as const),
    device_name: Constants.deviceName ?? `${Platform.OS} device`,
    app_version: Constants.expoConfig?.version ?? "0.1.0",
  };
}

export interface RegisterPayload {
  email: string;
  username: string;
  password: string;
  display_name: string;
  country: string;
  native_language: string;
  preferred_translation_language: string;
  bio?: string;
}

export const authApi = {
  getLanguages: () =>
    apiRequest<LanguageListResponse>("/languages", { auth: false }),

  getDemoProfiles: () =>
    apiRequest<DemoProfileOption[]>("/auth/demo-profiles", { auth: false }),

  register: (payload: RegisterPayload) =>
    apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      auth: false,
      body: { ...payload, device: getDeviceContext() },
    }),

  login: (identifier: string, password: string) =>
    apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      auth: false,
      body: { identifier, password, device: getDeviceContext() },
    }),

  logout: (refreshToken: string | null) =>
    apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      body: { refresh_token: refreshToken },
    }),

  verifyEmail: (email: string, token: string) =>
    apiRequest<UserProfile>("/auth/verify-email", {
      method: "POST",
      auth: false,
      body: { email, token },
    }),

  resendVerification: (email: string) =>
    apiRequest<{ message: string }>("/auth/resend-verification", {
      method: "POST",
      auth: false,
      body: { email },
    }),

  forgotPassword: (email: string) =>
    apiRequest<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      auth: false,
      body: { email },
    }),

  resetPassword: (email: string, token: string, new_password: string) =>
    apiRequest<{ message: string }>("/auth/reset-password", {
      method: "POST",
      auth: false,
      body: { email, token, new_password },
    }),

  googleLogin: (id_token: string, country: string, native_language: string, preferred_translation_language: string) =>
    apiRequest<AuthResponse>("/auth/google", {
      method: "POST",
      auth: false,
      body: {
        id_token,
        country,
        native_language,
        preferred_translation_language,
        device: getDeviceContext(),
      },
    }),
};
