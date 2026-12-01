import { apiRequest } from "@/services/apiClient";
import type {
  BlockedUserItem,
  PaginatedResponse,
  UserPreferences,
  UserProfile,
} from "@/types/api";

export interface UpdateProfilePayload {
  display_name?: string;
  username?: string;
  country?: string;
  native_language?: string;
  preferred_translation_language?: string;
  bio?: string;
  online_status?: "online" | "away" | "offline";
}

export type UpdatePreferencesPayload = Partial<Omit<UserPreferences, "updated_at">>;

export const userApi = {
  getMe: () => apiRequest<UserProfile>("/users/me"),

  updateProfile: (payload: UpdateProfilePayload) =>
    apiRequest<UserProfile>("/users/me", {
      method: "PATCH",
      body: payload,
    }),

  updatePreferences: (payload: UpdatePreferencesPayload) =>
    apiRequest<UserPreferences>("/users/me/preferences", {
      method: "PATCH",
      body: payload,
    }),

  uploadAvatar: (uri: string, mimeType = "image/jpeg", fileName = "avatar.jpg") => {
    const formData = new FormData();
    formData.append("file", {
      uri,
      type: mimeType,
      name: fileName,
    } as unknown as Blob);
    return apiRequest<UserProfile>("/users/me/avatar", {
      method: "POST",
      formData,
    });
  },

  getBlockedUsers: (limit = 20, offset = 0) =>
    apiRequest<PaginatedResponse<BlockedUserItem>>(
      `/users/me/blocked?limit=${limit}&offset=${offset}`
    ),

  deleteAccount: (password: string | null) =>
    apiRequest<{ message: string }>("/users/me", {
      method: "DELETE",
      body: {
        password,
        confirmation_phrase: "DELETE MY SAVERA ACCOUNT",
      },
    }),
};
