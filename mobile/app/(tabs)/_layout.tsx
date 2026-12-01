import { Tabs } from "expo-router";
import React from "react";

import { SaveraTabBar } from "@/components/navigation/SaveraTabBar";

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <SaveraTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="home" options={{ title: "HOME" }} />
      <Tabs.Screen name="chats" options={{ title: "CHATS" }} />
      <Tabs.Screen name="calls" options={{ title: "CALLS" }} />
      <Tabs.Screen name="contacts" options={{ title: "CONTACTS" }} />
      <Tabs.Screen name="profile" options={{ title: "PROFILE" }} />
    </Tabs>
  );
}
