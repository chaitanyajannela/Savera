import { create } from "zustand";

import { deleteSecureItem, getSecureItem, setSecureItem } from "@/services/secureStorage";
import { useThemeStore } from "@/store/themeStore";
import type { AuthResponse, TokenPair, UserProfile } from "@/types/api";

const ACCESS_KEY = "savera_access_token";
const REFRESH_KEY = "savera_refresh_token";
const USER_KEY = "savera_cached_user";

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  isHydrated: boolean;
  isAuthenticated: boolean;
  hydrate: () => Promise<void>;
  setSession: (auth: AuthResponse) => Promise<void>;
  updateTokens: (tokens: TokenPair) => Promise<void>;
  updateUser: (user: UserProfile) => Promise<void>;
  clearSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isHydrated: false,
  isAuthenticated: false,

  hydrate: async () => {
    try {
      const [accessToken, refreshToken, rawUser] = await Promise.all([
        getSecureItem(ACCESS_KEY),
        getSecureItem(REFRESH_KEY),
        getSecureItem(USER_KEY),
      ]);
      const parsedUser = rawUser ? (JSON.parse(rawUser) as UserProfile) : null;
      if (parsedUser?.preferences?.theme_mode) {
        await useThemeStore.getState().setThemeMode(parsedUser.preferences.theme_mode);
      }
      set({
        user: parsedUser,
        accessToken,
        refreshToken,
        isAuthenticated: Boolean(accessToken && refreshToken && parsedUser),
        isHydrated: true,
      });
    } catch {
      set({
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
        isHydrated: true,
      });
    }
  },

  setSession: async (auth) => {
    await Promise.all([
      setSecureItem(ACCESS_KEY, auth.tokens.access_token),
      setSecureItem(REFRESH_KEY, auth.tokens.refresh_token),
      setSecureItem(USER_KEY, JSON.stringify(auth.user)),
    ]);
    await useThemeStore.getState().setThemeMode(auth.user.preferences.theme_mode);
    set({
      user: auth.user,
      accessToken: auth.tokens.access_token,
      refreshToken: auth.tokens.refresh_token,
      isAuthenticated: true,
      isHydrated: true,
    });
  },

  updateTokens: async (tokens) => {
    await Promise.all([
      setSecureItem(ACCESS_KEY, tokens.access_token),
      setSecureItem(REFRESH_KEY, tokens.refresh_token),
    ]);
    set({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
  },

  updateUser: async (user) => {
    await setSecureItem(USER_KEY, JSON.stringify(user));
    await useThemeStore.getState().setThemeMode(user.preferences.theme_mode);
    set({ user });
  },

  clearSession: async () => {
    await Promise.all([
      deleteSecureItem(ACCESS_KEY),
      deleteSecureItem(REFRESH_KEY),
      deleteSecureItem(USER_KEY),
    ]);
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isHydrated: true,
    });
  },
}));
