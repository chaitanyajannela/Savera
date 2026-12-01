import NetInfo from "@react-native-community/netinfo";
import { create } from "zustand";

interface NetworkState {
  isConnected: boolean;
  isInternetReachable: boolean;
  isOffline: boolean;
  setNetworkStatus: (connected: boolean, reachable: boolean) => void;
  startListening: () => () => void;
  checkNow: () => Promise<boolean>;
}

export const useNetworkStore = create<NetworkState>((set) => ({
  isConnected: true,
  isInternetReachable: true,
  isOffline: false,
  setNetworkStatus: (connected, reachable) =>
    set({
      isConnected: connected,
      isInternetReachable: reachable,
      isOffline: !connected || !reachable,
    }),
  startListening: () => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const connected = Boolean(state.isConnected ?? true);
      const reachable = Boolean(state.isInternetReachable ?? connected);
      set({
        isConnected: connected,
        isInternetReachable: reachable,
        isOffline: !connected || !reachable,
      });
    });
    return unsubscribe;
  },
  checkNow: async () => {
    const state = await NetInfo.fetch();
    const connected = Boolean(state.isConnected ?? true);
    const reachable = Boolean(state.isInternetReachable ?? connected);
    const offline = !connected || !reachable;
    set({
      isConnected: connected,
      isInternetReachable: reachable,
      isOffline: offline,
    });
    return !offline;
  },
}));
