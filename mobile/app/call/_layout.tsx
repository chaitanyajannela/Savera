import { Stack } from "expo-router";
import React from "react";

export default function CallLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "fade",
      }}
    />
  );
}
