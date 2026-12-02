import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { callingApi } from "@/services/callingApi";
import { contactsApi } from "@/services/contactsApi";
import { useAuthStore } from "@/store/authStore";
import type { TranslationMode } from "@/types/api";

export const SOCIAL_CALL_KEYS = {
  contactsOverview: ["contacts", "overview"] as const,
  notifications: ["notifications", "list"] as const,
  callsHistory: ["calls", "history"] as const,
  callDetail: (id: string) => ["calls", "detail", id] as const,
  iceServers: ["calls", "ice-servers"] as const,
};

export function useContactsOverviewQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: SOCIAL_CALL_KEYS.contactsOverview,
    queryFn: () => contactsApi.getOverview(),
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useNotificationsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: SOCIAL_CALL_KEYS.notifications,
    queryFn: () => contactsApi.listNotifications(40, 0),
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useCallsHistoryQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: SOCIAL_CALL_KEYS.callsHistory,
    queryFn: () => callingApi.listCalls(40, 0),
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useCallDetailQuery(callId: string | undefined) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: SOCIAL_CALL_KEYS.callDetail(callId ?? ""),
    queryFn: () => callingApi.getCall(callId!),
    enabled: isAuthenticated && Boolean(callId),
    staleTime: 3_000,
  });
}

export function useSendFriendRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, note }: { userId: string; note?: string }) =>
      contactsApi.sendFriendRequest(userId, note),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useRespondFriendRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      action,
    }: {
      requestId: string;
      action: "accept" | "reject" | "cancel";
    }) => contactsApi.respondFriendRequest(requestId, action),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.notifications });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
}

export function useRemoveContactMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (friendUserId: string) => contactsApi.removeContact(friendUserId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useBlockUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason?: string }) =>
      contactsApi.blockUser(userId, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["messaging", "conversations"] });
    },
  });
}

export function useUnblockUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetUserId: string) => contactsApi.unblockUser(targetUserId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
    },
  });
}

export function useMarkNotificationsReadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId?: string) => contactsApi.markNotificationsRead(notificationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.notifications });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useInitiateCallMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      callee_user_id: string;
      call_type: "voice" | "video";
      conversation_id?: string | null;
      ai_translation_enabled?: boolean;
      translation_mode?: TranslationMode;
      spoken_language?: string;
      target_language?: string;
    }) => callingApi.initiateCall(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.callsHistory });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}
