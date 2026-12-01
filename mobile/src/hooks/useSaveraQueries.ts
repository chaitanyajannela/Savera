import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { authApi } from "@/services/authApi";
import { homeApi } from "@/services/homeApi";
import { userApi, type UpdatePreferencesPayload, type UpdateProfilePayload } from "@/services/userApi";
import { useAuthStore } from "@/store/authStore";

export const QUERY_KEYS = {
  languages: ["languages"] as const,
  me: ["me"] as const,
  homeSummary: ["home", "summary"] as const,
  conversations: ["home", "conversations"] as const,
  calls: ["home", "calls"] as const,
  contacts: ["home", "contacts"] as const,
  blockedUsers: ["users", "blocked"] as const,
};

export function useLanguagesQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.languages,
    queryFn: authApi.getLanguages,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMeQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.me,
    queryFn: async () => {
      const profile = await userApi.getMe();
      await useAuthStore.getState().updateUser(profile);
      return profile;
    },
    enabled: isAuthenticated,
  });
}

export function useHomeSummaryQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.homeSummary,
    queryFn: homeApi.getSummary,
    enabled: isAuthenticated,
  });
}

export function useConversationsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.conversations,
    queryFn: () => homeApi.getConversations(25, 0),
    enabled: isAuthenticated,
  });
}

export function useCallsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.calls,
    queryFn: () => homeApi.getCalls(25, 0),
    enabled: isAuthenticated,
  });
}

export function useContactsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.contacts,
    queryFn: () => homeApi.getContacts(25, 0),
    enabled: isAuthenticated,
  });
}

export function useBlockedUsersQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: QUERY_KEYS.blockedUsers,
    queryFn: () => userApi.getBlockedUsers(50, 0),
    enabled: isAuthenticated,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => userApi.updateProfile(payload),
    onSuccess: async (updatedUser) => {
      await useAuthStore.getState().updateUser(updatedUser);
      queryClient.setQueryData(QUERY_KEYS.me, updatedUser);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.homeSummary });
    },
  });
}

export function useUpdatePreferencesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdatePreferencesPayload) => userApi.updatePreferences(payload),
    onSuccess: async (updatedPrefs) => {
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        const merged = { ...currentUser, preferences: updatedPrefs };
        await useAuthStore.getState().updateUser(merged);
        queryClient.setQueryData(QUERY_KEYS.me, merged);
      }
    },
  });
}
