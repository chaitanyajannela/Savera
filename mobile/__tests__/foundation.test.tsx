import { render, waitFor } from "@testing-library/react-native";
import React from "react";

import { DemoProfilesCard } from "@/components/auth/DemoProfilesCard";
import { TranslationIndicator } from "@/components/ui/TranslationIndicator";
import { FALLBACK_LANGUAGES } from "@/constants/languages";
import { apiRequest } from "@/services/apiClient";
import { authApi } from "@/services/authApi";
import { useAuthStore } from "@/store/authStore";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { BRAND_COLORS, DARK_THEME, LIGHT_THEME } from "@/theme/tokens";
import type { AuthResponse } from "@/types/api";

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
}));

describe("SAVERA Phase 1 Foundation", () => {
  it("matches exact SAVERA brand color tokens", () => {
    expect(BRAND_COLORS.midnight).toBe("#11121A");
    expect(BRAND_COLORS.electricViolet).toBe("#795CFF");
    expect(BRAND_COLORS.lavender).toBe("#B7A5FF");
    expect(BRAND_COLORS.coral).toBe("#FF786B");
    expect(BRAND_COLORS.softPink).toBe("#FFB7C5");
    expect(BRAND_COLORS.mint).toBe("#82E6C1");
    expect(LIGHT_THEME.colors.background).toBe("#F8F8FC");
    expect(LIGHT_THEME.colors.surface).toBe("#FFFFFF");
    expect(LIGHT_THEME.colors.textPrimary).toBe("#20202B");
    expect(LIGHT_THEME.colors.textSecondary).toBe("#858595");
    expect(DARK_THEME.colors.background).toBe("#11121A");
  });

  it("gates unreleased languages until STT, MT, and TTS verification pass", () => {
    const byCode = Object.fromEntries(FALLBACK_LANGUAGES.map((l) => [l.code, l]));
    expect(byCode.en.profile_selectable).toBe(true);
    expect(byCode.id.profile_selectable).toBe(true);
    expect(byCode.en.is_live_translation_ready).toBe(true);
    expect(byCode.id.is_live_translation_ready).toBe(true);
    for (const planned of ["hi", "te", "es", "fr", "de", "ja", "ko", "pt"]) {
      expect(byCode[planned].release_tier).toBe("planned");
      expect(byCode[planned].profile_selectable).toBe(false);
      expect(byCode[planned].is_live_translation_ready).toBe(false);
    }
  });

  it("renders the signature AI translation indicator", () => {
    const { getByText } = render(
      <ThemeProvider>
        <TranslationIndicator sourceCode="en" targetCode="id" active />
      </ThemeProvider>
    );
    expect(getByText("AI LIVE TRANSLATION")).toBeTruthy();
    expect(getByText("ENGLISH ⇄ INDONESIAN")).toBeTruthy();
  });

  it("persists session and rotates JWT transparently on 401", async () => {
    const sampleAuth: AuthResponse = {
      user: {
        id: "user-1",
        email: "arya@example.com",
        username: "arya_id",
        display_name: "Arya",
        avatar_url: null,
        country: "Indonesia",
        native_language: "id",
        preferred_translation_language: "en",
        bio: null,
        is_email_verified: true,
        online_status: "online",
        last_seen_at: null,
        created_at: new Date().toISOString(),
        preferences: {
          default_translation_mode: "voice_and_subtitles",
          auto_translate_messages: true,
          auto_translate_calls: true,
          ai_audio_processing_consent: true,
          retain_call_transcripts: false,
          show_online_status: true,
          show_last_seen: true,
          read_receipts_enabled: true,
          push_messages_enabled: true,
          push_calls_enabled: true,
          push_friend_requests_enabled: true,
          theme_mode: "dark",
          updated_at: new Date().toISOString(),
        },
      },
      tokens: {
        access_token: "old-access",
        refresh_token: "old-refresh",
        token_type: "bearer",
        expires_in: 900,
      },
      email_verification_required: false,
    };

    await useAuthStore.getState().setSession(sampleAuth);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    const refreshedAuth: AuthResponse = {
      ...sampleAuth,
      tokens: {
        access_token: "new-access",
        refresh_token: "new-refresh",
        token_type: "bearer",
        expires_in: 900,
      },
    };

    const originalFetch = global.fetch;
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ detail: "Expired" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => refreshedAuth,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: true }),
      });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await apiRequest<{ ok: boolean }>("/users/me");
    expect(result.ok).toBe(true);
    expect(useAuthStore.getState().accessToken).toBe("new-access");
    expect(useAuthStore.getState().refreshToken).toBe("new-refresh");

    global.fetch = originalFetch;
    await useAuthStore.getState().clearSession();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("renders instant demo profile options when enabled in development", async () => {
    const spy = jest.spyOn(authApi, "getDemoProfiles").mockResolvedValue([
      {
        username: "alice_demo",
        email: "alice.demo@savera.app",
        display_name: "Alice Morgan",
        country: "United States",
        native_language: "en",
        preferred_translation_language: "id",
        bio: "Demo speaker",
        password: "SaveraDemo!2026",
      },
      {
        username: "budi_demo",
        email: "budi.demo@savera.app",
        display_name: "Budi Santoso",
        country: "Indonesia",
        native_language: "id",
        preferred_translation_language: "en",
        bio: "Demo speaker",
        password: "SaveraDemo!2026",
      },
    ]);

    const { getByText } = render(
      <ThemeProvider>
        <DemoProfilesCard />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByText("Instant Demo Profiles")).toBeTruthy();
      expect(getByText(/Alice Morgan/)).toBeTruthy();
      expect(getByText(/Budi Santoso/)).toBeTruthy();
    });
    spy.mockRestore();
  });
});
