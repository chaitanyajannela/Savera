import { create } from "zustand";

import { getSecureItem, setSecureItem } from "@/services/secureStorage";
import type { ThemePreference } from "@/types/api";

const THEME_STORAGE_KEY = "savera_theme_mode";

interface ThemeState {
  themeMode: ThemePreference;
  hydrated: boolean;
  hydrateTheme: () => Promise<void>;
  setThemeMode: (mode: ThemePreference) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeMode: "system",
  hydrated: false,
  hydrateTheme: async () => {
    const saved = await getSecureItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      set({ themeMode: saved, hydrated: true });
    } else {
      set({ hydrated: true });
    }
  },
  setThemeMode: async (mode) => {
    set({ themeMode: mode });
    await setSecureItem(THEME_STORAGE_KEY, mode);
  },
}));
