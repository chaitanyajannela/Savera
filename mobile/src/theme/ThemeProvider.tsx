import React, { createContext, useContext, useMemo } from "react";
import { useColorScheme } from "react-native";

import { useThemeStore } from "@/store/themeStore";
import { DARK_THEME, LIGHT_THEME, SaveraTheme } from "@/theme/tokens";

const ThemeContext = createContext<SaveraTheme>(DARK_THEME);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const preference = useThemeStore((state) => state.themeMode);

  const theme = useMemo(() => {
    const resolved =
      preference === "system" ? (systemScheme === "light" ? "light" : "dark") : preference;
    return resolved === "light" ? LIGHT_THEME : DARK_THEME;
  }, [preference, systemScheme]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useSaveraTheme(): SaveraTheme {
  return useContext(ThemeContext);
}
