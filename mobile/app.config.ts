import { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "SAVERA",
  slug: "savera",
  scheme: "savera",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  splash: {
    image: "./assets/splash-icon.png",
    resizeMode: "contain",
    backgroundColor: "#11121A",
  },
  android: {
    package: "com.savera.app",
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#11121A",
    },
    permissions: [
      "android.permission.INTERNET",
      "android.permission.ACCESS_NETWORK_STATE",
      "android.permission.RECORD_AUDIO",
      "android.permission.CAMERA",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.BLUETOOTH",
      "android.permission.BLUETOOTH_CONNECT",
      "android.permission.WAKE_LOCK",
      "android.permission.POST_NOTIFICATIONS",
    ],
  },
  ios: {
    bundleIdentifier: "com.savera.app",
    supportsTablet: false,
    infoPlist: {
      NSMicrophoneUsageDescription:
        "SAVERA uses your microphone for voice calls, video calls, and live AI voice translation.",
      NSCameraUsageDescription:
        "SAVERA uses your camera for private video calls and profile photos.",
      NSPhotoLibraryUsageDescription:
        "SAVERA accesses your photo library when you upload a profile picture or share media.",
    },
  },
  plugins: [
    "expo-router",
    "expo-asset",
    "expo-font",
    "expo-secure-store",
    [
      "expo-image-picker",
      {
        photosPermission: "Allow SAVERA to access photos to update your profile picture.",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://10.0.2.2:8000/api/v1",
    wsBaseUrl: process.env.EXPO_PUBLIC_WS_BASE_URL ?? "ws://10.0.2.2:8000/ws",
  },
});
