import { Eye, EyeOff } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";

interface SaveraInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  isPassword?: boolean;
}

export function SaveraInput({
  label,
  error,
  helperText,
  leftIcon,
  isPassword = false,
  style,
  multiline,
  ...rest
}: SaveraInputProps) {
  const theme = useSaveraTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(isPassword);

  const borderColor = error
    ? theme.colors.coral
    : focused
    ? theme.colors.primary
    : theme.colors.border;

  return (
    <View style={styles.wrapper}>
      <SaveraText variant="caption" tone="secondary" style={styles.label}>
        {label}
      </SaveraText>
      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor,
            borderRadius: theme.radii.md,
            minHeight: multiline ? 96 : 52,
            alignItems: multiline ? "flex-start" : "center",
            paddingVertical: multiline ? 12 : 0,
          },
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={theme.colors.textSecondary}
          secureTextEntry={isPassword ? hidden : false}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          multiline={multiline}
          style={[
            styles.input,
            {
              color: theme.colors.textPrimary,
              fontFamily: theme.typography.body,
              textAlignVertical: multiline ? "top" : "center",
            },
            style,
          ]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            onPress={() => setHidden((prev) => !prev)}
            hitSlop={10}
            style={styles.eyeButton}
          >
            {hidden ? (
              <Eye size={18} color={theme.colors.textSecondary} />
            ) : (
              <EyeOff size={18} color={theme.colors.primary} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <SaveraText variant="caption" tone="coral" style={styles.feedback}>
          {error}
        </SaveraText>
      ) : helperText ? (
        <SaveraText variant="caption" tone="secondary" style={styles.feedback}>
          {helperText}
        </SaveraText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    marginBottom: 6,
    fontWeight: "600",
  },
  inputContainer: {
    flexDirection: "row",
    borderWidth: 1.5,
    paddingHorizontal: 14,
  },
  leftIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  eyeButton: {
    paddingLeft: 8,
  },
  feedback: {
    marginTop: 5,
  },
});
