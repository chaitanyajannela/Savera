import React from "react";
import { Text, type TextProps } from "react-native";

import { useSaveraTheme } from "@/theme";

export type SaveraTextVariant =
  | "hero"
  | "h1"
  | "h2"
  | "h3"
  | "body"
  | "bodyMedium"
  | "bodySemi"
  | "caption"
  | "meta";

interface SaveraTextProps extends TextProps {
  variant?: SaveraTextVariant;
  tone?: "primary" | "secondary" | "accent" | "mint" | "coral" | "onPrimary" | "onMidnight";
}

export function SaveraText({
  variant = "body",
  tone = "primary",
  style,
  children,
  ...rest
}: SaveraTextProps) {
  const theme = useSaveraTheme();

  const colorMap = {
    primary: theme.colors.textPrimary,
    secondary: theme.colors.textSecondary,
    accent: theme.colors.primary,
    mint: theme.colors.mint,
    coral: theme.colors.coral,
    onPrimary: theme.colors.textOnPrimary,
    onMidnight: theme.colors.textOnMidnight,
  } as const;

  const variantStyles = {
    hero: { fontFamily: theme.typography.displayExtra, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
    h1: { fontFamily: theme.typography.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
    h2: { fontFamily: theme.typography.displaySemi, fontSize: 19, lineHeight: 25, letterSpacing: -0.2 },
    h3: { fontFamily: theme.typography.displaySemi, fontSize: 16, lineHeight: 22 },
    body: { fontFamily: theme.typography.body, fontSize: 15, lineHeight: 22 },
    bodyMedium: { fontFamily: theme.typography.bodyMedium, fontSize: 15, lineHeight: 22 },
    bodySemi: { fontFamily: theme.typography.bodySemi, fontSize: 15, lineHeight: 22 },
    caption: { fontFamily: theme.typography.body, fontSize: 13, lineHeight: 18 },
    meta: { fontFamily: theme.typography.monoMetaBold, fontSize: 12, lineHeight: 16, letterSpacing: 0.4 },
  } as const;

  return (
    <Text style={[variantStyles[variant], { color: colorMap[tone] }, style]} {...rest}>
      {children}
    </Text>
  );
}
