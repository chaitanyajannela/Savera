import { ArrowLeftRight } from "lucide-react-native";
import React from "react";
import { StyleSheet, View } from "react-native";

import { SaveraText } from "@/components/ui/SaveraText";
import { getLanguageDisplay } from "@/constants/languages";
import { useSaveraTheme } from "@/theme";

export function LanguagePairBadge({
  nativeCode,
  targetCode,
}: {
  nativeCode: string;
  targetCode: string;
}) {
  const theme = useSaveraTheme();
  const nativeLang = getLanguageDisplay(nativeCode);
  const targetLang = getLanguageDisplay(targetCode);

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: theme.colors.primarySoft,
          borderColor: theme.colors.glassBorder,
          borderRadius: theme.radii.pill,
        },
      ]}
    >
      <SaveraText variant="meta" tone="accent">
        {`${nativeLang.flag_emoji} ${nativeLang.name}`}
      </SaveraText>
      <ArrowLeftRight size={12} color={theme.colors.primary} style={styles.arrow} />
      <SaveraText variant="meta" tone="accent">
        {`${targetLang.flag_emoji} ${targetLang.name}`}
      </SaveraText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  arrow: {
    marginHorizontal: 6,
  },
});
