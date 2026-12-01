import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Home, MessageCircle, PhoneCall, User, Users } from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";
import { triggerSelectionHaptic } from "@/utils/haptics";

const TAB_CONFIG: Record<string, { label: string; Icon: typeof Home }> = {
  home: { label: "HOME", Icon: Home },
  chats: { label: "CHATS", Icon: MessageCircle },
  calls: { label: "CALLS", Icon: PhoneCall },
  contacts: { label: "CONTACTS", Icon: Users },
  profile: { label: "PROFILE", Icon: User },
};

export function SaveraTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useSaveraTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.outerWrapper,
        {
          paddingBottom: Math.max(insets.bottom, 10),
          backgroundColor: theme.colors.background,
        },
      ]}
    >
      <View
        style={[
          styles.dock,
          {
            backgroundColor: theme.colors.tabBarBackground,
            borderColor: theme.colors.tabBarBorder,
            borderRadius: theme.radii.xl,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] ?? { label: route.name.toUpperCase(), Icon: Home };
          const IconComponent = config.Icon;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              triggerSelectionHaptic();
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              onPress={onPress}
              style={styles.tabButton}
            >
              <View
                style={[
                  styles.iconPill,
                  {
                    backgroundColor: isFocused ? theme.colors.primarySoft : "transparent",
                    borderRadius: theme.radii.pill,
                  },
                ]}
              >
                <IconComponent
                  size={20}
                  color={isFocused ? theme.colors.primary : theme.colors.textSecondary}
                  strokeWidth={isFocused ? 2.4 : 1.9}
                />
              </View>
              <SaveraText
                variant="meta"
                tone={isFocused ? "accent" : "secondary"}
                style={styles.tabLabel}
              >
                {config.label}
              </SaveraText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    elevation: 6,
    shadowColor: "#11121A",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 9.5,
    letterSpacing: 0.5,
  },
});
