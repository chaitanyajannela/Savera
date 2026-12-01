import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface SaveraButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: ViewStyle;
  testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function SaveraButton({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  testID,
}: SaveraButtonProps) {
  const theme = useSaveraTheme();
  const scale = useSharedValue(1);
  const isBlocked = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: isBlocked ? 0.58 : 1,
  }));

  const handlePress = () => {
    if (isBlocked) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const innerContent = (
    <View style={styles.contentRow}>
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === "primary" || variant === "danger" ? "#FFFFFF" : theme.colors.primary}
        />
      ) : (
        <>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <SaveraText
            variant="bodySemi"
            tone={variant === "primary" || variant === "danger" ? "onPrimary" : variant === "ghost" ? "accent" : "primary"}
          >
            {label}
          </SaveraText>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </>
      )}
    </View>
  );

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      disabled={isBlocked}
      onPress={handlePress}
      onPressIn={() => {
        scale.value = withSpring(0.97, { damping: 18, stiffness: 320 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 18, stiffness: 320 });
      }}
      style={[animatedStyle, style]}
    >
      {variant === "primary" ? (
        <LinearGradient
          colors={theme.gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.base, { borderRadius: theme.radii.md }]}
        >
          {innerContent}
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.base,
            {
              borderRadius: theme.radii.md,
              backgroundColor:
                variant === "danger"
                  ? theme.colors.coral
                  : variant === "secondary"
                  ? theme.colors.surfaceElevated
                  : "transparent",
              borderWidth: variant === "secondary" ? 1 : 0,
              borderColor: theme.colors.border,
            },
          ]}
        >
          {innerContent}
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  },
});
