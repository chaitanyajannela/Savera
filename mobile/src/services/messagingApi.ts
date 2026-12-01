import { Platform } from "react-native";

import { APP_CONFIG } from "@/constants/config";
import { apiRequest } from "@/services/apiClient";
import type {
  ConversationItem,
  MessageItem,
  PaginatedResponse,
  TranslateMessageResponse,
  UserLookup,
} from "@/types/api";

export interface UploadAttachmentInput {
  attachmentType: "image" | "video" | "voice" | "file";
  file: {
    uri?: string;
    webFile?: Blob;
    mimeType?: string;
    name?: string;
  };
  caption?: string;
  durationMs?: number;
  replyToId?: string | null;
}

export function resolveMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (
    /^https?:\/\//i.test(pathOrUrl) ||
    pathOrUrl.startsWith("blob:") ||
    pathOrUrl.startsWith("data:")
  ) {
    return pathOrUrl;
  }
  const root = APP_CONFIG.apiRootUrl.replace(/\/+$/, "");
  return `${root}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

export const messagingApi = {
  searchUsers: (query = "", limit = 20) =>
    apiRequest<UserLookup[]>(
      `/users/search?q=${encodeURIComponent(query)}&limit=${limit}`
    ),

  listConversations: (limit = 30, offset = 0) =>
    apiRequest<PaginatedResponse<ConversationItem>>(
      `/conversations?limit=${limit}&offset=${offset}`
    ),

  getConversation: (conversationId: string) =>
    apiRequest<ConversationItem>(`/conversations/${conversationId}`),

  createOrGetDirectConversation: (peerUserId: string) =>
    apiRequest<ConversationItem>("/conversations/direct", {
      method: "POST",
      body: { peer_user_id: peerUserId },
    }),

  createGroupConversation: (title: string, memberIds: string[]) =>
    apiRequest<ConversationItem>("/conversations/group", {
      method: "POST",
      body: { title, member_ids: memberIds },
    }),

  pinConversation: (conversationId: string, enabled: boolean) =>
    apiRequest<ConversationItem>(`/conversations/${conversationId}/pin`, {
      method: "PATCH",
      body: { enabled },
    }),

  muteConversation: (conversationId: string, enabled: boolean) =>
    apiRequest<ConversationItem>(`/conversations/${conversationId}/mute`, {
      method: "PATCH",
      body: { enabled },
    }),

  listMessages: (conversationId: string, limit = 50, beforeId?: string) => {
    const query = beforeId
      ? `limit=${limit}&before_id=${encodeURIComponent(beforeId)}`
      : `limit=${limit}`;
    return apiRequest<PaginatedResponse<MessageItem>>(
      `/conversations/${conversationId}/messages?${query}`
    );
  },

  searchMessages: (conversationId: string, query: string, limit = 30) =>
    apiRequest<MessageItem[]>(
      `/conversations/${conversationId}/messages/search?q=${encodeURIComponent(query)}&limit=${limit}`
    ),

  sendMessage: (
    conversationId: string,
    payload: {
      original_text: string;
      reply_to_id?: string | null;
      client_message_id?: string;
    }
  ) =>
    apiRequest<MessageItem>(`/conversations/${conversationId}/messages`, {
      method: "POST",
      body: {
        message_type: "text",
        ...payload,
      },
    }),

  uploadAttachment: async (
    conversationId: string,
    params: UploadAttachmentInput
  ): Promise<MessageItem> => {
    const formData = new FormData();
    formData.append("attachment_type", params.attachmentType);
    if (params.caption?.trim()) {
      formData.append("caption", params.caption.trim());
    }
    if (typeof params.durationMs === "number" && params.durationMs > 0) {
      formData.append("duration_ms", String(Math.round(params.durationMs)));
    }
    if (params.replyToId) {
      formData.append("reply_to_id", params.replyToId);
    }

    const fallbackExt =
      params.attachmentType === "image"
        ? ".jpg"
        : params.attachmentType === "video"
          ? ".mp4"
          : params.attachmentType === "voice"
            ? Platform.OS === "web"
              ? ".webm"
              : ".m4a"
            : ".bin";
    const fileName = params.file.name || `${params.attachmentType}_${Date.now()}${fallbackExt}`;
    const mimeType =
      params.file.mimeType ||
      (params.attachmentType === "image"
        ? "image/jpeg"
        : params.attachmentType === "video"
          ? "video/mp4"
          : params.attachmentType === "voice"
            ? Platform.OS === "web"
              ? "audio/webm"
              : "audio/m4a"
            : "application/octet-stream");

    if (params.file.webFile) {
      formData.append("file", params.file.webFile, fileName);
    } else if (Platform.OS === "web" && params.file.uri) {
      const response = await fetch(params.file.uri);
      const blob = await response.blob();
      formData.append("file", blob, fileName);
    } else if (params.file.uri) {
      formData.append("file", {
        uri: params.file.uri,
        type: mimeType,
        name: fileName,
      } as unknown as Blob);
    } else {
      throw new Error("No attachment file selected.");
    }

    return apiRequest<MessageItem>(`/conversations/${conversationId}/attachments`, {
      method: "POST",
      formData,
    });
  },

  editMessage: (conversationId: string, messageId: string, originalText: string) =>
    apiRequest<MessageItem>(`/conversations/${conversationId}/messages/${messageId}`, {
      method: "PATCH",
      body: { original_text: originalText },
    }),

  deleteMessage: (conversationId: string, messageId: string) =>
    apiRequest<MessageItem>(`/conversations/${conversationId}/messages/${messageId}`, {
      method: "DELETE",
    }),

  forwardMessage: (
    conversationId: string,
    messageId: string,
    targetConversationId: string
  ) =>
    apiRequest<MessageItem>(`/conversations/${conversationId}/messages/${messageId}/forward`, {
      method: "POST",
      body: { target_conversation_id: targetConversationId },
    }),

  toggleReaction: (conversationId: string, messageId: string, emoji: string) =>
    apiRequest<MessageItem>(`/conversations/${conversationId}/messages/${messageId}/reactions`, {
      method: "POST",
      body: { emoji },
    }),

  translateMessage: (
    conversationId: string,
    messageId: string,
    targetLanguage: string,
    sourceLanguage?: string | null
  ) =>
    apiRequest<TranslateMessageResponse>(
      `/conversations/${conversationId}/messages/${messageId}/translate`,
      {
        method: "POST",
        body: {
          target_language: targetLanguage,
          source_language: sourceLanguage ?? undefined,
        },
      }
    ),

  markRead: (conversationId: string, lastReadMessageId?: string | null) =>
    apiRequest<{ message: string }>(`/conversations/${conversationId}/read`, {
      method: "POST",
      body: { last_read_message_id: lastReadMessageId ?? null },
    }),
};
