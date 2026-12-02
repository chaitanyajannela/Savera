import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { SOCIAL_CALL_KEYS } from "@/hooks/useSocialAndCallQueries";
import { saveraCallController } from "@/services/callController";
import { messagingApi, type UploadAttachmentInput } from "@/services/messagingApi";
import { useAuthStore } from "@/store/authStore";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import type {
  ChatWsEvent,
  ConversationItem,
  MessageItem,
  MessageTranslation,
  PaginatedResponse,
  UserProfile,
} from "@/types/api";

export const MESSAGING_KEYS = {
  conversations: ["messaging", "conversations"] as const,
  conversation: (id: string) => ["messaging", "conversation", id] as const,
  messages: (id: string) => ["messaging", "messages", id] as const,
  userSearch: (q: string) => ["messaging", "user-search", q] as const,
  messageSearch: (id: string, q: string) => ["messaging", "message-search", id, q] as const,
};

export function getViewerTargetLanguage(
  user: Pick<UserProfile, "native_language" | "preferred_translation_language"> | null | undefined,
  detectedSourceLang?: string | null
): string {
  if (!user) return "en";
  if (detectedSourceLang && user.preferred_translation_language === detectedSourceLang) {
    return user.native_language;
  }
  return user.preferred_translation_language || user.native_language;
}

export function findTranslationForLanguage(
  translations: MessageTranslation[],
  targetLanguage: string
): MessageTranslation | null {
  return translations.find((t) => t.target_language === targetLanguage) ?? null;
}

function sortConversations(items: ConversationItem[]): ConversationItem[] {
  return [...items].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
    const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
    return tb - ta;
  });
}

function upsertMessageInPage(
  page: PaginatedResponse<MessageItem> | undefined,
  incoming: MessageItem
): PaginatedResponse<MessageItem> | undefined {
  if (!page) return page;
  const idx = page.items.findIndex(
    (m) =>
      m.id === incoming.id ||
      (incoming.client_message_id && m.client_message_id === incoming.client_message_id)
  );
  if (idx >= 0) {
    const nextItems = [...page.items];
    nextItems[idx] = incoming;
    return { ...page, items: nextItems };
  }
  return {
    ...page,
    total: page.total + 1,
    items: [...page.items, incoming],
  };
}

export function syncWsEventToCache(
  queryClient: QueryClient,
  event: ChatWsEvent,
  currentUserId: string | null | undefined
): void {
  const realtime = useChatRealtimeStore.getState();

  switch (event.type) {
    case "pong":
      return;

    case "typing.start":
    case "typing.stop":
      if (event.user_id !== currentUserId) {
        realtime.setTyping(event.conversation_id, event.user_id, event.type === "typing.start");
      }
      return;

    case "presence.updated":
      realtime.setPresence(event.user_id, event.online_status, event.last_seen_at);
      queryClient.setQueryData<PaginatedResponse<ConversationItem>>(
        MESSAGING_KEYS.conversations,
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((convo) => ({
              ...convo,
              peer:
                convo.peer && convo.peer.id === event.user_id
                  ? {
                      ...convo.peer,
                      online_status: event.online_status,
                      last_seen_at: event.last_seen_at,
                    }
                  : convo.peer,
              members: convo.members.map((m) =>
                m.user_id === event.user_id
                  ? {
                      ...m,
                      online_status: event.online_status,
                      last_seen_at: event.last_seen_at,
                    }
                  : m
              ),
            })),
          };
        }
      );
      return;

    case "message.created": {
      if (event.message.sender_id) {
        realtime.setTyping(event.conversation_id, event.message.sender_id, false);
      }
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => upsertMessageInPage(old, event.message)
      );
      let foundConvo = false;
      queryClient.setQueryData<PaginatedResponse<ConversationItem>>(
        MESSAGING_KEYS.conversations,
        (old) => {
          if (!old) return old;
          const next = old.items.map((convo) => {
            if (convo.id !== event.conversation_id) return convo;
            foundConvo = true;
            const isFromOther =
              Boolean(event.message.sender_id) && event.message.sender_id !== currentUserId;
            return {
              ...convo,
              last_message: event.message,
              last_message_at: event.message.created_at,
              unread_count: isFromOther ? convo.unread_count + 1 : convo.unread_count,
            };
          });
          return { ...old, items: sortConversations(next) };
        }
      );
      if (!foundConvo) {
        void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      }
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
      return;
    }

    case "message.updated":
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => upsertMessageInPage(old, event.message)
      );
      queryClient.setQueryData<PaginatedResponse<ConversationItem>>(
        MESSAGING_KEYS.conversations,
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((c) =>
              c.id === event.conversation_id && c.last_message?.id === event.message.id
                ? { ...c, last_message: event.message }
                : c
            ),
          };
        }
      );
      return;

    case "message.deleted":
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((m) =>
              m.id === event.message_id
                ? {
                    ...m,
                    deleted_at: event.deleted_at ?? new Date().toISOString(),
                    original_text: null,
                    translations: [],
                    attachments: [],
                  }
                : m
            ),
          };
        }
      );
      return;

    case "message.reaction":
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((m) =>
              m.id === event.message_id ? { ...m, reactions: event.reactions } : m
            ),
          };
        }
      );
      return;

    case "message.delivered": {
      const deliveredSet = new Set(event.message_ids);
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((m) =>
              deliveredSet.has(m.id) ? { ...m, delivered_at: event.delivered_at } : m
            ),
          };
        }
      );
      return;
    }

    case "message.read":
      if (event.reader_id === currentUserId) return;
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => {
          if (!old) return old;
          const targetIdx = event.last_read_message_id
            ? old.items.findIndex((m) => m.id === event.last_read_message_id)
            : old.items.length - 1;
          const cutoff = targetIdx >= 0 ? targetIdx : old.items.length - 1;
          return {
            ...old,
            items: old.items.map((m, idx) =>
              idx <= cutoff && m.sender_id === currentUserId ? { ...m, is_read_by_peer: true } : m
            ),
          };
        }
      );
      return;

    case "message.translated":
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(event.conversation_id),
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((m) => {
              if (m.id !== event.message_id) return m;
              const filtered = m.translations.filter(
                (t) => t.target_language !== event.translation.target_language
              );
              return { ...m, translations: [...filtered, event.translation] };
            }),
          };
        }
      );
      return;

    case "friend_request.received":
    case "friend_request.responded":
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.contactsOverview });
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.notifications });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
      return;

    case "call.invite":
    case "call.accepted":
    case "call.ended":
      void saveraCallController.handleWsEvent(event, currentUserId ?? undefined);
      void queryClient.invalidateQueries({ queryKey: SOCIAL_CALL_KEYS.callsHistory });
      void queryClient.invalidateQueries({
        queryKey: SOCIAL_CALL_KEYS.callDetail(event.call.id),
      });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
      return;

    case "call.settings_updated":
      void saveraCallController.handleWsEvent(event, currentUserId ?? undefined);
      void queryClient.invalidateQueries({
        queryKey: SOCIAL_CALL_KEYS.callDetail(event.call.id),
      });
      return;

    case "call.sdp":
    case "call.ice":
    case "call.media_state":
    case "call.quality":
    case "call.ringing":
    case "call.subtitle":
    case "call.subtitle_echo":
    case "call.translated_audio":
    case "call.translation_fallback":
      void saveraCallController.handleWsEvent(event, currentUserId ?? undefined);
      return;
  }
}

export function useMessagingConversationsQuery() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: MESSAGING_KEYS.conversations,
    queryFn: () => messagingApi.listConversations(50, 0),
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useConversationDetailQuery(conversationId: string | undefined) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: MESSAGING_KEYS.conversation(conversationId ?? ""),
    queryFn: () => messagingApi.getConversation(conversationId!),
    enabled: isAuthenticated && Boolean(conversationId),
  });
}

export function useConversationMessagesQuery(conversationId: string | undefined) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: MESSAGING_KEYS.messages(conversationId ?? ""),
    queryFn: () => messagingApi.listMessages(conversationId!, 60),
    enabled: isAuthenticated && Boolean(conversationId),
    staleTime: 5_000,
  });
}

export function useUserSearchQuery(query: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const trimmed = query.trim();
  return useQuery({
    queryKey: MESSAGING_KEYS.userSearch(trimmed),
    queryFn: () => messagingApi.searchUsers(trimmed, 25),
    enabled: isAuthenticated && trimmed.length >= 1,
    staleTime: 10_000,
  });
}

export function useCreateDirectConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (peerUserId: string) => messagingApi.createOrGetDirectConversation(peerUserId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useCreateGroupConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ title, memberIds }: { title: string; memberIds: string[] }) =>
      messagingApi.createGroupConversation(title, memberIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useSendMessageMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      original_text: string;
      reply_to_id?: string | null;
      client_message_id?: string;
    }) => messagingApi.sendMessage(conversationId, payload),
    onSuccess: (created) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(conversationId),
        (old) => upsertMessageInPage(old, created)
      );
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useUploadAttachmentMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: UploadAttachmentInput) =>
      messagingApi.uploadAttachment(conversationId, params),
    onSuccess: (created) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(conversationId),
        (old) => upsertMessageInPage(old, created)
      );
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useEditMessageMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, originalText }: { messageId: string; originalText: string }) =>
      messagingApi.editMessage(conversationId, messageId, originalText),
    onSuccess: (updated) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(conversationId),
        (old) => upsertMessageInPage(old, updated)
      );
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
    },
  });
}

export function useDeleteMessageMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => messagingApi.deleteMessage(conversationId, messageId),
    onSuccess: (deleted) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(conversationId),
        (old) => upsertMessageInPage(old, deleted)
      );
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
    },
  });
}

export function useForwardMessageMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      targetConversationId,
    }: {
      messageId: string;
      targetConversationId: string;
    }) => messagingApi.forwardMessage(conversationId, messageId, targetConversationId),
    onSuccess: (forwarded, vars) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(vars.targetConversationId),
        (old) => upsertMessageInPage(old, forwarded)
      );
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
    },
  });
}

export function useToggleReactionMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, emoji }: { messageId: string; emoji: string }) =>
      messagingApi.toggleReaction(conversationId, messageId, emoji),
    onSuccess: (updated) => {
      queryClient.setQueryData<PaginatedResponse<MessageItem>>(
        MESSAGING_KEYS.messages(conversationId),
        (old) => upsertMessageInPage(old, updated)
      );
    },
  });
}

export function useTranslateMessageMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      targetLanguage,
      sourceLanguage,
    }: {
      messageId: string;
      targetLanguage: string;
      sourceLanguage?: string | null;
    }) =>
      messagingApi.translateMessage(conversationId, messageId, targetLanguage, sourceLanguage),
    onSuccess: (resp) => {
      if (resp.translation) {
        const translation = resp.translation;
        queryClient.setQueryData<PaginatedResponse<MessageItem>>(
          MESSAGING_KEYS.messages(conversationId),
          (old) => {
            if (!old) return old;
            return {
              ...old,
              items: old.items.map((m) => {
                if (m.id !== resp.message_id) return m;
                const filtered = m.translations.filter(
                  (t) => t.target_language !== translation.target_language
                );
                return { ...m, translations: [...filtered, translation] };
              }),
            };
          }
        );
      }
    },
  });
}

export function useMarkConversationReadMutation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (lastReadMessageId?: string | null) =>
      messagingApi.markRead(conversationId, lastReadMessageId),
    onSuccess: () => {
      queryClient.setQueryData<PaginatedResponse<ConversationItem>>(
        MESSAGING_KEYS.conversations,
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((c) =>
              c.id === conversationId ? { ...c, unread_count: 0 } : c
            ),
          };
        }
      );
    },
  });
}

export function usePinConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, enabled }: { conversationId: string; enabled: boolean }) =>
      messagingApi.pinConversation(conversationId, enabled),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
      void queryClient.invalidateQueries({ queryKey: ["home-summary"] });
    },
  });
}

export function useMuteConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, enabled }: { conversationId: string; enabled: boolean }) =>
      messagingApi.muteConversation(conversationId, enabled),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MESSAGING_KEYS.conversations });
    },
  });
}
