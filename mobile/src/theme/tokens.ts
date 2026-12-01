export const BRAND_COLORS = {
  midnight: "#11121A",
  electricViolet: "#795CFF",
  lavender: "#B7A5FF",
  coral: "#FF786B",
  softPink: "#FFB7C5",
  mint: "#82E6C1",
  lightBackground: "#F8F8FC",
  lightSurface: "#FFFFFF",
  lightPrimaryText: "#20202B",
  lightSecondaryText: "#858595",
} as const;

export interface SaveraTheme {
  mode: "light" | "dark";
  isDark: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceElevated: string;
    surfaceMuted: string;
    glassBackground: string;
    glassBorder: string;
    border: string;
    primary: string;
    primarySoft: string;
    lavender: string;
    midnight: string;
    coral: string;
    softPink: string;
    mint: string;
    textPrimary: string;
    textSecondary: string;
    textOnPrimary: string;
    textOnMidnight: string;
    success: string;
    warning: string;
    danger: string;
    tabBarBackground: string;
    tabBarBorder: string;
  };
  gradients: {
    primary: readonly [string, string];
    heroDark: readonly [string, string, string];
    softAura: readonly [string, string];
    mintPulse: readonly [string, string];
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radii: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
  typography: {
    display: string;
    displaySemi: string;
    displayExtra: string;
    body: string;
    bodyMedium: string;
    bodySemi: string;
    monoMeta: string;
    monoMetaBold: string;
  };
}

const SHARED_METRICS = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 20,
    xl: 24,
    xxl: 32,
  },
  radii: {
    sm: 10,
    md: 16,
    lg: 22,
    xl: 28,
    pill: 9999,
  },
  typography: {
    display: "PlusJakartaSans_700Bold",
    displaySemi: "PlusJakartaSans_600SemiBold",
    displayExtra: "PlusJakartaSans_800ExtraBold",
    body: "Inter_400Regular",
    bodyMedium: "Inter_500Medium",
    bodySemi: "Inter_600SemiBold",
    monoMeta: "Manrope_600SemiBold",
    monoMetaBold: "Manrope_700Bold",
  },
} as const;

export const LIGHT_THEME: SaveraTheme = {
  mode: "light",
  isDark: false,
  colors: {
    background: BRAND_COLORS.lightBackground,
    surface: BRAND_COLORS.lightSurface,
    surfaceElevated: "#FFFFFF",
    surfaceMuted: "#EFEFF7",
    glassBackground: "rgba(255, 255, 255, 0.78)",
    glassBorder: "rgba(121, 92, 255, 0.14)",
    border: "rgba(32, 32, 43, 0.08)",
    primary: BRAND_COLORS.electricViolet,
    primarySoft: "rgba(121, 92, 255, 0.12)",
    lavender: BRAND_COLORS.lavender,
    midnight: BRAND_COLORS.midnight,
    coral: BRAND_COLORS.coral,
    softPink: BRAND_COLORS.softPink,
    mint: BRAND_COLORS.mint,
    textPrimary: BRAND_COLORS.lightPrimaryText,
    textSecondary: BRAND_COLORS.lightSecondaryText,
    textOnPrimary: "#FFFFFF",
    textOnMidnight: "#F8F8FC",
    success: "#1FB680",
    warning: "#F59E0B",
    danger: BRAND_COLORS.coral,
    tabBarBackground: "rgba(255, 255, 255, 0.92)",
    tabBarBorder: "rgba(32, 32, 43, 0.08)",
  },
  gradients: {
    primary: ["#795CFF", "#9E87FF"],
    heroDark: ["#11121A", "#1C1A2E", "#281F54"],
    softAura: ["#EFEAFF", "#FDEBF0"],
    mintPulse: ["#82E6C1", "#795CFF"],
  },
  ...SHARED_METRICS,
};

export const DARK_THEME: SaveraTheme = {
  mode: "dark",
  isDark: true,
  colors: {
    background: BRAND_COLORS.midnight,
    surface: "#181A25",
    surfaceElevated: "#202333",
    surfaceMuted: "#26293B",
    glassBackground: "rgba(24, 26, 37, 0.80)",
    glassBorder: "rgba(183, 165, 255, 0.16)",
    border: "rgba(183, 165, 255, 0.12)",
    primary: BRAND_COLORS.electricViolet,
    primarySoft: "rgba(121, 92, 255, 0.22)",
    lavender: BRAND_COLORS.lavender,
    midnight: BRAND_COLORS.midnight,
    coral: BRAND_COLORS.coral,
    softPink: BRAND_COLORS.softPink,
    mint: BRAND_COLORS.mint,
    textPrimary: "#F4F4FA",
    textSecondary: "#9B9CB0",
    textOnPrimary: "#FFFFFF",
    textOnMidnight: "#F8F8FC",
    success: BRAND_COLORS.mint,
    warning: "#FBBF24",
    danger: BRAND_COLORS.coral,
    tabBarBackground: "rgba(24, 26, 37, 0.94)",
    tabBarBorder: "rgba(183, 165, 255, 0.12)",
  },
  gradients: {
    primary: ["#795CFF", "#B7A5FF"],
    heroDark: ["#171928", "#221D42", "#2F2466"],
    softAura: ["#1D1B30", "#2A1F2C"],
    mintPulse: ["#82E6C1", "#795CFF"],
  },
  ...SHARED_METRICS,
};
