import { create } from "zustand";

interface ChatRealtimeState {
  isConnected: boolean;
  typingByConversation: Record<string, Record<string, number>>;
  presenceByUser: Record<string, { online_status: string; last_seen_at: string | null }>;
  setConnected: (connected: boolean) => void;
  setTyping: (conversationId: string, userId: string, active: boolean) => void;
  pruneExpiredTyping: (nowMs?: number) => void;
  setPresence: (userId: string, online_status: string, last_seen_at: string | null) => void;
  reset: () => void;
}

const TYPING_TTL_MS = 6000;

export const useChatRealtimeStore = create<ChatRealtimeState>((set) => ({
  isConnected: false,
  typingByConversation: {},
  presenceByUser: {},

  setConnected: (isConnected) => set({ isConnected }),

  setTyping: (conversationId, userId, active) =>
    set((state) => {
      const currentMap = { ...(state.typingByConversation[conversationId] ?? {}) };
      if (active) {
        currentMap[userId] = Date.now() + TYPING_TTL_MS;
      } else {
        delete currentMap[userId];
      }
      return {
        typingByConversation: {
          ...state.typingByConversation,
          [conversationId]: currentMap,
        },
      };
    }),

  pruneExpiredTyping: (nowMs = Date.now()) =>
    set((state) => {
      let changed = false;
      const next: Record<string, Record<string, number>> = {};
      for (const [convoId, usersMap] of Object.entries(state.typingByConversation)) {
        const filtered: Record<string, number> = {};
        for (const [uid, expiresAt] of Object.entries(usersMap)) {
          if (expiresAt > nowMs) {
            filtered[uid] = expiresAt;
          } else {
            changed = true;
          }
        }
        if (Object.keys(filtered).length > 0) {
          next[convoId] = filtered;
        } else if (Object.keys(usersMap).length > 0) {
          changed = true;
        }
      }
      return changed ? { typingByConversation: next } : state;
    }),

  setPresence: (userId, online_status, last_seen_at) =>
    set((state) => ({
      presenceByUser: {
        ...state.presenceByUser,
        [userId]: { online_status, last_seen_at },
      },
    })),

  reset: () =>
    set({
      isConnected: false,
      typingByConversation: {},
      presenceByUser: {},
    }),
}));
