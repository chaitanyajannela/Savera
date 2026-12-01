import { Check, Lock, Search, X } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SaveraText } from "@/components/ui/SaveraText";
import { COUNTRIES } from "@/constants/countries";
import { FALLBACK_LANGUAGES } from "@/constants/languages";
import { useSaveraTheme } from "@/theme";
import type { LanguageCapability } from "@/types/api";

export function LanguagePickerModal({
  visible,
  title,
  selectedCode,
  languages = FALLBACK_LANGUAGES,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  selectedCode: string;
  languages?: LanguageCapability[];
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const theme = useSaveraTheme();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.modalRoot, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <SaveraText variant="h2">{title}</SaveraText>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close language picker">
            <X size={22} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <View style={[styles.noticeBox, { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md }]}>
          <SaveraText variant="caption" tone="accent">
            Only verified initial languages (English & Indonesian) can be activated now. Additional languages unlock after speech recognition, translation, and speech synthesis testing.
          </SaveraText>
        </View>
        <FlatList
          data={languages}
          keyExtractor={(item) => item.code}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isSelected = item.code === selectedCode;
            const disabled = !item.profile_selectable;
            return (
              <Pressable
                disabled={disabled}
                onPress={() => {
                  onSelect(item.code);
                  onClose();
                }}
                style={[
                  styles.row,
                  {
                    backgroundColor: isSelected ? theme.colors.primarySoft : theme.colors.surfaceElevated,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radii.md,
                    opacity: disabled ? 0.55 : 1,
                  },
                ]}
              >
                <View style={styles.rowLeft}>
                  <SaveraText variant="h2" style={styles.flag}>
                    {item.flag_emoji}
                  </SaveraText>
                  <View>
                    <SaveraText variant="bodySemi">{item.name}</SaveraText>
                    <SaveraText variant="caption" tone="secondary">
                      {item.native_name}
                      {disabled ? " • Testing pending (Phase 5)" : ""}
                    </SaveraText>
                  </View>
                </View>
                {disabled ? (
                  <Lock size={16} color={theme.colors.textSecondary} />
                ) : isSelected ? (
                  <Check size={18} color={theme.colors.primary} />
                ) : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

export function CountryPickerModal({
  visible,
  selectedCountry,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedCountry: string;
  onSelect: (country: string) => void;
  onClose: () => void;
}) {
  const theme = useSaveraTheme();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...COUNTRIES];
    return COUNTRIES.filter((c) => c.toLowerCase().includes(q));
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.modalRoot, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <SaveraText variant="h2">Select Country</SaveraText>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close country picker">
            <X size={22} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Search size={18} color={theme.colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country..."
            placeholderTextColor={theme.colors.textSecondary}
            style={[styles.searchInput, { color: theme.colors.textPrimary }]}
          />
        </View>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isSelected = item === selectedCountry;
            return (
              <Pressable
                onPress={() => {
                  onSelect(item);
                  onClose();
                }}
                style={[
                  styles.row,
                  {
                    backgroundColor: isSelected ? theme.colors.primarySoft : theme.colors.surfaceElevated,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <SaveraText variant="bodySemi">{item}</SaveraText>
                {isSelected ? <Check size={18} color={theme.colors.primary} /> : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  noticeBox: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 12,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 20,
    marginTop: 14,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  listContent: {
    padding: 20,
    gap: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
    borderWidth: 1,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  flag: {
    fontSize: 22,
  },
});
