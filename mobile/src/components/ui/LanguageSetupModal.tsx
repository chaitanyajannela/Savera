import { Check, Lock, Languages, X } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { SaveraButton } from "@/components/ui/SaveraButton";
import { SaveraText } from "@/components/ui/SaveraText";
import { FALLBACK_LANGUAGES } from "@/constants/languages";
import { useLanguagesQuery } from "@/hooks/useSaveraQueries";
import { useSaveraTheme } from "@/theme";

interface LanguageSetupModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  spokenQuestion?: string;
  targetQuestion?: string;
  initialSpoken: string;
  initialTarget: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: (selection: {
    spokenLanguage: string;
    targetLanguage: string;
  }) => void | Promise<void>;
  onClose: () => void;
}

export function LanguageSetupModal({
  visible,
  title = "Choose Your Languages",
  subtitle = "Pick what language you speak and what language to translate incoming speech & messages into.",
  spokenQuestion = "1. What language do you speak?",
  targetQuestion = "2. Translate incoming messages & speech to:",
  initialSpoken,
  initialTarget,
  confirmLabel = "Save Languages",
  busy = false,
  onConfirm,
  onClose,
}: LanguageSetupModalProps) {
  const theme = useSaveraTheme();
  const { data: langResponse } = useLanguagesQuery();
  const languages = langResponse?.languages ?? FALLBACK_LANGUAGES;

  const selectableLanguages = useMemo(
    () => languages.filter((lang) => lang.profile_selectable),
    [languages]
  );
  const upcomingLanguages = useMemo(
    () => languages.filter((lang) => !lang.profile_selectable),
    [languages]
  );

  const [spokenLanguage, setSpokenLanguage] = useState(initialSpoken);
  const [targetLanguage, setTargetLanguage] = useState(initialTarget);

  useEffect(() => {
    if (visible) {
      setSpokenLanguage(initialSpoken || "en");
      setTargetLanguage(initialTarget || "en");
    }
  }, [initialSpoken, initialTarget, visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.xl,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.titleWrap}>
              <Languages size={18} color={theme.colors.primary} />
              <SaveraText variant="h2" style={{ flex: 1 }}>
                {title}
              </SaveraText>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityLabel="Close language setup"
            >
              <X size={20} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <SaveraText variant="caption" tone="secondary">
            {subtitle}
          </SaveraText>

          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 14 }}>
            <View style={styles.questionGroup}>
              <SaveraText variant="bodySemi">{spokenQuestion}</SaveraText>
              <View style={styles.optionRow}>
                {selectableLanguages.map((lang) => {
                  const selected = spokenLanguage === lang.code;
                  return (
                    <Pressable
                      key={`spoken-${lang.code}`}
                      onPress={() => setSpokenLanguage(lang.code)}
                      accessibilityRole="button"
                      accessibilityLabel={`Speak ${lang.name}`}
                      style={[
                        styles.langOption,
                        {
                          backgroundColor: selected
                            ? theme.colors.primarySoft
                            : theme.colors.surfaceMuted,
                          borderColor: selected
                            ? theme.colors.primary
                            : theme.colors.border,
                          borderRadius: theme.radii.md,
                        },
                      ]}
                    >
                      <SaveraText variant="h3">{lang.flag_emoji}</SaveraText>
                      <View style={{ flex: 1 }}>
                        <SaveraText variant="bodySemi">{lang.name}</SaveraText>
                        <SaveraText variant="caption" tone="secondary">
                          {lang.native_name}
                        </SaveraText>
                      </View>
                      {selected ? (
                        <Check size={16} color={theme.colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.questionGroup}>
              <SaveraText variant="bodySemi">{targetQuestion}</SaveraText>
              <View style={styles.optionRow}>
                {selectableLanguages.map((lang) => {
                  const selected = targetLanguage === lang.code;
                  return (
                    <Pressable
                      key={`target-${lang.code}`}
                      onPress={() => setTargetLanguage(lang.code)}
                      accessibilityRole="button"
                      accessibilityLabel={`Translate to ${lang.name}`}
                      style={[
                        styles.langOption,
                        {
                          backgroundColor: selected
                            ? "rgba(130, 230, 193, 0.16)"
                            : theme.colors.surfaceMuted,
                          borderColor: selected
                            ? theme.colors.mint
                            : theme.colors.border,
                          borderRadius: theme.radii.md,
                        },
                      ]}
                    >
                      <SaveraText variant="h3">{lang.flag_emoji}</SaveraText>
                      <View style={{ flex: 1 }}>
                        <SaveraText variant="bodySemi">{lang.name}</SaveraText>
                        <SaveraText variant="caption" tone="secondary">
                          {lang.native_name}
                        </SaveraText>
                      </View>
                      {selected ? (
                        <Check size={16} color={theme.colors.mint} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {upcomingLanguages.length > 0 ? (
              <View
                style={[
                  styles.upcomingBox,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <View style={styles.upcomingHeader}>
                  <Lock size={13} color={theme.colors.textSecondary} />
                  <SaveraText variant="meta" tone="secondary">
                    MORE LANGUAGES COMING SOON
                  </SaveraText>
                </View>
                <SaveraText variant="caption" tone="secondary">
                  {upcomingLanguages.map((l) => `${l.flag_emoji} ${l.name}`).join(" • ")}
                </SaveraText>
              </View>
            ) : null}
          </ScrollView>

          <SaveraButton
            label={confirmLabel}
            loading={busy}
            onPress={() => {
              void onConfirm({ spokenLanguage, targetLanguage });
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(6, 8, 16, 0.72)",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    borderWidth: 1,
    padding: 18,
    gap: 12,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  titleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  questionGroup: { gap: 8 },
  optionRow: { gap: 8 },
  langOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  upcomingBox: {
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  upcomingHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
});
