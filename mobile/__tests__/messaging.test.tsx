import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import { MessageBubble } from "@/components/chat/MessageBubble";
import {
  findTranslationForLanguage,
  getViewerTargetLanguage,
  MESSAGING_KEYS,
  syncWsEventToCache,
} from "@/hooks/useMessagingQueries";
import { buildChatWsUrl } from "@/services/wsClient";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type {
  ConversationItem,
  MessageItem,
  PaginatedResponse,
  UserProfile,
} from "@/types/api";

function makeProfile(
  id: string,
  nativeLang: string,
  preferredLang: string
): UserProfile {
  return {
    id,
    email: `${id}@example.com`,
    username: `user_${id}`,
    display_name: id === "user-budi" ? "Budi" : "Alice",
    avatar_url: null,
    country: nativeLang === "id" ? "Indonesia" : "United States",
    native_language: nativeLang,
    preferred_translation_language: preferredLang,
    bio: null,
    is_email_verified: true,
    online_status: "online",
    last_seen_at: null,
    created_at: "2026-12-01T10:00:00Z",
    preferences: {
      default_translation_mode: "voice_and_subtitles",
      auto_translate_messages: true,
      auto_translate_calls: true,
      ai_audio_processing_consent: true,
      retain_call_transcripts: false,
      show_online_status: true,
      show_last_seen: true,
      read_receipts_enabled: true,
      push_messages_enabled: true,
      push_calls_enabled: true,
      push_friend_requests_enabled: true,
      theme_mode: "dark",
      updated_at: "2026-12-01T10:00:00Z",
    },
  };
}

function makeMessage(overrides: Partial<MessageItem> = {}): MessageItem {
  return {
    id: "msg-1",
    conversation_id: "convo-1",
    sender_id: "user-alice",
    sender_name: "Alice",
    sender_avatar_url: null,
    reply_to: null,
    forwarded_from_id: null,
    message_type: "text",
    original_text: "Hey! How was your day?",
    detected_language: "en",
    client_message_id: null,
    is_edited: false,
    edited_at: null,
    delivered_at: null,
    deleted_at: null,
    created_at: "2026-12-01T10:01:00Z",
    translations: [
      {
        source_language: "en",
        target_language: "id",
        translated_text: "Hai! Bagaimana harimu?",
        provider_name: "nllb-200-distilled-600M",
        created_at: "2026-12-01T10:01:01Z",
      },
    ],
    attachments: [],
    reactions: [],
    is_read_by_peer: false,
    ...overrides,
  };
}

describe("SAVERA Phase 2 Messaging & AI Translation", () => {
  beforeEach(() => {
    useChatRealtimeStore.getState().reset();
  });

  it("resolves incoming viewer target language consistently without losing bilingual pairs", () => {
    const budiPair = makeProfile("user-budi", "id", "en");
    const budiDirect = makeProfile("user-budi-2", "id", "id");
    expect(getViewerTargetLanguage(budiPair, "en")).toBe("id");
    expect(getViewerTargetLanguage(budiDirect, "en")).toBe("id");
    expect(buildChatWsUrl("jwt.abc.def")).toContain("/ws/chat?token=jwt.abc.def");
  });

  it("syncs WebSocket events into React Query cache while preserving original_text", () => {
    const queryClient = new QueryClient();
    const initialConvo: ConversationItem = {
      id: "convo-1",
      conversation_type: "direct",
      title: "Alice",
      avatar_url: null,
      is_pinned: false,
      is_muted: false,
      unread_count: 0,
      last_message_at: null,
      last_message: null,
      peer: {
        id: "user-alice",
        username: "alice",
        display_name: "Alice",
        avatar_url: null,
        country: "United States",
        native_language: "en",
        preferred_translation_language: "id",
        online_status: "offline",
        last_seen_at: null,
      },
      members: [],
    };
    queryClient.setQueryData<PaginatedResponse<ConversationItem>>(
      MESSAGING_KEYS.conversations,
      { items: [initialConvo], total: 1, limit: 30, offset: 0 }
    );
    queryClient.setQueryData<PaginatedResponse<MessageItem>>(
      MESSAGING_KEYS.messages("convo-1"),
      { items: [], total: 0, limit: 50, offset: 0 }
    );

    syncWsEventToCache(
      queryClient,
      { type: "typing.start", conversation_id: "convo-1", user_id: "user-alice" },
      "user-budi"
    );
    expect(useChatRealtimeStore.getState().typingByConversation["convo-1"]["user-alice"]).toBeDefined();

    const msg = makeMessage();
    syncWsEventToCache(
      queryClient,
      { type: "message.created", conversation_id: "convo-1", message: msg },
      "user-budi"
    );

    const msgs = queryClient.getQueryData<PaginatedResponse<MessageItem>>(
      MESSAGING_KEYS.messages("convo-1")
    );
    expect(msgs?.items).toHaveLength(1);
    expect(msgs?.items[0].original_text).toBe("Hey! How was your day?");
    expect(findTranslationForLanguage(msgs!.items[0].translations, "id")?.translated_text).toBe(
      "Hai! Bagaimana harimu?"
    );
    expect(useChatRealtimeStore.getState().typingByConversation["convo-1"]["user-alice"]).toBeUndefined();

    const convos = queryClient.getQueryData<PaginatedResponse<ConversationItem>>(
      MESSAGING_KEYS.conversations
    );
    expect(convos?.items[0].unread_count).toBe(1);
    queryClient.clear();
  });

  it("renders translated text with preserved original and allows toggling back to original", () => {
    const budi = makeProfile("user-budi", "id", "id");
    const msg = makeMessage();

    const { getByText, queryByText } = render(
      <ThemeProvider>
        <MessageBubble
          message={msg}
          currentUser={budi}
          isGroup={false}
          showAutoTranslations
          onTranslate={jest.fn()}
          onToggleReaction={jest.fn()}
          onOpenActions={jest.fn()}
          onPreviewImage={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByText("Hai! Bagaimana harimu?")).toBeTruthy();
    expect(getByText("Hey! How was your day?")).toBeTruthy();
    expect(getByText("EN → ID")).toBeTruthy();

    fireEvent.press(getByText("Original"));
    expect(queryByText("Hai! Bagaimana harimu?")).toBeNull();
    expect(getByText("Hey! How was your day?")).toBeTruthy();
  });

  it("offers manual translate fallback and non-blocking error notice", () => {
    const budi = makeProfile("user-budi", "id", "id");
    const untranslated = makeMessage({ translations: [] });
    const onTranslate = jest.fn();

    const { getByText } = render(
      <ThemeProvider>
        <MessageBubble
          message={untranslated}
          currentUser={budi}
          isGroup={false}
          showAutoTranslations
          translationError="Translation unavailable — original message preserved."
          onTranslate={onTranslate}
          onToggleReaction={jest.fn()}
          onOpenActions={jest.fn()}
          onPreviewImage={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByText("Translation unavailable — original message preserved.")).toBeTruthy();
    fireEvent.press(getByText("Translate → ID"));
    expect(onTranslate).toHaveBeenCalledWith(untranslated, "id");
  });
});
