import { Audio } from "expo-av";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowLeft,
  BellOff,
  FileText,
  Image as ImageIcon,
  Languages,
  Mic,
  Paperclip,
  Phone,
  Pin,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  ForwardPickerModal,
  ImageLightboxModal,
  MessageActionsModal,
} from "@/components/chat/ChatModals";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { LanguageSetupModal } from "@/components/ui/LanguageSetupModal";
import { SaveraText } from "@/components/ui/SaveraText";
import { ErrorState, LoadingState } from "@/components/ui/ScreenState";
import {
  useConversationDetailQuery,
  useConversationMessagesQuery,
  useDeleteMessageMutation,
  useEditMessageMutation,
  useForwardMessageMutation,
  useMarkConversationReadMutation,
  useMessagingConversationsQuery,
  useMuteConversationMutation,
  usePinConversationMutation,
  useSendMessageMutation,
  useToggleReactionMutation,
  useTranslateMessageMutation,
  useUploadAttachmentMutation,
} from "@/hooks/useMessagingQueries";
import { useUpdateProfileMutation } from "@/hooks/useSaveraQueries";
import { useInitiateCallMutation } from "@/hooks/useSocialAndCallQueries";
import { ApiError } from "@/services/apiClient";
import { saveraCallController } from "@/services/callController";
import { messagingApi, resolveMediaUrl } from "@/services/messagingApi";
import { chatWsClient } from "@/services/wsClient";
import { useAuthStore } from "@/store/authStore";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import { useSaveraTheme } from "@/theme";
import type { MessageItem, OnlineStatus } from "@/types/api";
import { confirmAction, notifyMessage } from "@/utils/dialogs";
import { triggerLightHaptic, triggerSelectionHaptic } from "@/utils/haptics";

function toOnlineStatus(val: string | null | undefined): OnlineStatus {
  if (val === "online" || val === "away" || val === "in_call") return val;
  return "offline";
}

const COMPOSER_EMOJIS = ["😀", "😅", "❤️", "🙏", "👍", "🎉", "🔥", "🌟", "☕", "✈️"];

function createClientMessageId(): string {
  return `cli_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function ChatThreadScreen() {
  const theme = useSaveraTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const conversationId = Array.isArray(params.id) ? params.id[0] ?? "" : params.id ?? "";

  const currentUser = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const typingMap = useChatRealtimeStore((s) => s.typingByConversation);
  const presenceMap = useChatRealtimeStore((s) => s.presenceByUser);

  const { data: convo } = useConversationDetailQuery(conversationId);
  const {
    data: messagesPage,
    isLoading,
    error,
    refetch,
  } = useConversationMessagesQuery(conversationId);
  const { data: allConversations } = useMessagingConversationsQuery();

  const sendMessage = useSendMessageMutation(conversationId);
  const uploadAttachment = useUploadAttachmentMutation(conversationId);
  const editMessage = useEditMessageMutation(conversationId);
  const deleteMessage = useDeleteMessageMutation(conversationId);
  const forwardMessage = useForwardMessageMutation(conversationId);
  const toggleReaction = useToggleReactionMutation(conversationId);
  const translateMessage = useTranslateMessageMutation(conversationId);
  const markRead = useMarkConversationReadMutation(conversationId);
  const pinConvo = usePinConversationMutation();
  const muteConvo = useMuteConversationMutation();
  const updateProfile = useUpdateProfileMutation();
  const initiateCall = useInitiateCallMutation();

  const [olderMessages, setOlderMessages] = useState<MessageItem[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [startingCall, setStartingCall] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [pendingCallType, setPendingCallType] = useState<"voice" | "video" | null>(null);

  const [draftText, setDraftText] = useState("");
  const [showAutoTranslations, setShowAutoTranslations] = useState(true);
  const [replyTarget, setReplyTarget] = useState<MessageItem | null>(null);
  const [editingTarget, setEditingTarget] = useState<MessageItem | null>(null);
  const [selectedActionMsg, setSelectedActionMsg] = useState<MessageItem | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<MessageItem | null>(null);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);

  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [showAttachTray, setShowAttachTray] = useState(false);

  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<MessageItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});
  const [translationErrors, setTranslationErrors] = useState<Record<string, string>>({});

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingMs, setRecordingMs] = useState(0);

  const listRef = useRef<FlatList<MessageItem> | null>(null);
  const lastMarkedIdRef = useRef<string | null>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setOlderMessages([]);
    lastMarkedIdRef.current = null;
  }, [conversationId]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      chatWsClient.sendTyping(conversationId, false);
    };
  }, [conversationId]);

  const combinedMessages = useMemo(() => {
    const latestItems = messagesPage?.items ?? [];
    if (olderMessages.length === 0) return latestItems;
    const latestIds = new Set(latestItems.map((m) => m.id));
    const mergedOlder = olderMessages.filter((m) => !latestIds.has(m.id));
    return [...mergedOlder, ...latestItems];
  }, [messagesPage?.items, olderMessages]);

  const displayedMessages = searchResults ?? combinedMessages;
  const totalCount = messagesPage?.total ?? combinedMessages.length;
  const hasOlder = !searchResults && combinedMessages.length < totalCount;

  useEffect(() => {
    if (!conversationId || combinedMessages.length === 0) return;
    const lastMsg = combinedMessages[combinedMessages.length - 1];
    if (
      lastMsg &&
      lastMsg.sender_id !== currentUser?.id &&
      lastMarkedIdRef.current !== lastMsg.id
    ) {
      lastMarkedIdRef.current = lastMsg.id;
      markRead.mutate(lastMsg.id);
    }
  }, [combinedMessages, conversationId, currentUser?.id, markRead]);

  const typingPeerNames = useMemo(() => {
    const activeIds = Object.keys(typingMap[conversationId] ?? {}).filter(
      (uid) => uid !== currentUser?.id
    );
    if (activeIds.length === 0) return [];
    return activeIds.map((uid) => {
      const member = convo?.members.find((m) => m.user_id === uid);
      return member?.display_name ?? "Peer";
    });
  }, [convo?.members, conversationId, currentUser?.id, typingMap]);

  const peerLiveStatus = useMemo(() => {
    if (!convo?.peer) return null;
    return presenceMap[convo.peer.id]?.online_status ?? convo.peer.online_status;
  }, [convo?.peer, presenceMap]);

  const handleLoadOlder = async () => {
    if (!combinedMessages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldestId = combinedMessages[0].id;
      const page = await messagingApi.listMessages(conversationId, 40, oldestId);
      setOlderMessages((prev) => [...page.items, ...prev]);
    } catch (err) {
      notifyMessage("Error", err instanceof ApiError ? err.message : "Could not load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleStartCall = (callType: "voice" | "video") => {
    if (!convo?.peer || !currentUser || !accessToken || startingCall) return;
    triggerLightHaptic();
    setPendingCallType(callType);
  };

  const confirmStartCall = async (spokenLanguage: string, targetLanguage: string) => {
    if (!convo?.peer || !currentUser || !accessToken || !pendingCallType || startingCall) return;
    setStartingCall(true);
    try {
      const created = await initiateCall.mutateAsync({
        callee_user_id: convo.peer.id,
        call_type: pendingCallType,
        conversation_id: convo.id,
        ai_translation_enabled: true,
        translation_mode: currentUser.preferences?.default_translation_mode ?? "voice_and_subtitles",
        spoken_language: spokenLanguage,
        target_language: targetLanguage,
      });
      await saveraCallController.initializeActiveSession(created, currentUser.id, accessToken);
      setPendingCallType(null);
      router.push(`/call/${created.id}` as Href);
    } catch (err) {
      notifyMessage("Call unavailable", err instanceof Error ? err.message : "Could not start call.");
    } finally {
      setStartingCall(false);
    }
  };

  const handleDraftChange = (text: string) => {
    setDraftText(text);
    if (!conversationId || editingTarget) return;

    const hasContent = text.trim().length > 0;
    if (hasContent) {
      const now = Date.now();
      if (now - lastTypingSentAtRef.current > 2000) {
        lastTypingSentAtRef.current = now;
        chatWsClient.sendTyping(conversationId, true);
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        chatWsClient.sendTyping(conversationId, false);
      }, 2500);
    } else {
      chatWsClient.sendTyping(conversationId, false);
    }
  };

  const handleSendText = async () => {
    const cleaned = draftText.trim();
    if (!cleaned || !conversationId) return;

    chatWsClient.sendTyping(conversationId, false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    if (editingTarget) {
      const targetId = editingTarget.id;
      setEditingTarget(null);
      setDraftText("");
      try {
        await editMessage.mutateAsync({ messageId: targetId, originalText: cleaned });
        triggerLightHaptic();
      } catch (err) {
        setDraftText(cleaned);
        notifyMessage("Edit failed", err instanceof ApiError ? err.message : "Could not edit message.");
      }
      return;
    }

    const replyId = replyTarget?.id ?? null;
    setDraftText("");
    setReplyTarget(null);
    setShowEmojiTray(false);

    try {
      await sendMessage.mutateAsync({
        original_text: cleaned,
        reply_to_id: replyId,
        client_message_id: createClientMessageId(),
      });
      triggerLightHaptic();
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      setDraftText(cleaned);
      notifyMessage("Send failed", err instanceof ApiError ? err.message : "Could not send message.");
    }
  };

  const handleTranslate = async (message: MessageItem, targetLanguage: string) => {
    setTranslatingIds((prev) => ({ ...prev, [message.id]: true }));
    setTranslationErrors((prev) => {
      const next = { ...prev };
      delete next[message.id];
      return next;
    });
    try {
      const resp = await translateMessage.mutateAsync({
        messageId: message.id,
        targetLanguage,
        sourceLanguage: message.detected_language,
      });
      if (resp.status === "unavailable") {
        setTranslationErrors((prev) => ({
          ...prev,
          [message.id]: resp.error_detail || "Translation unavailable — original message preserved.",
        }));
      }
    } catch (err) {
      setTranslationErrors((prev) => ({
        ...prev,
        [message.id]:
          err instanceof ApiError ? err.message : "Translation failed — original text preserved.",
      }));
    } finally {
      setTranslatingIds((prev) => ({ ...prev, [message.id]: false }));
    }
  };

  const handlePickMedia = async () => {
    setShowAttachTray(false);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      notifyMessage("Permission Needed", "Allow photo library access to send images or videos.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets?.[0]) return;

    const asset = picked.assets[0];
    const isVideo = asset.type === "video" || (asset.mimeType?.startsWith("video/") ?? false);
    try {
      await uploadAttachment.mutateAsync({
        attachmentType: isVideo ? "video" : "image",
        file: {
          uri: asset.uri,
          webFile: (asset as unknown as { file?: Blob }).file,
          mimeType: asset.mimeType ?? undefined,
          name: asset.fileName ?? undefined,
        },
        durationMs: asset.duration ? Math.round(asset.duration) : undefined,
        replyToId: replyTarget?.id ?? null,
      });
      setReplyTarget(null);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err) {
      notifyMessage("Upload failed", err instanceof ApiError ? err.message : "Could not upload media.");
    }
  };

  const handlePickDocument = async () => {
    setShowAttachTray(false);
    const picked = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    try {
      await uploadAttachment.mutateAsync({
        attachmentType: "file",
        file: {
          uri: asset.uri,
          webFile: (asset as unknown as { file?: Blob }).file,
          mimeType: asset.mimeType ?? undefined,
          name: asset.name,
        },
        replyToId: replyTarget?.id ?? null,
      });
      setReplyTarget(null);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err) {
      notifyMessage("Upload failed", err instanceof ApiError ? err.message : "Could not upload document.");
    }
  };

  const stopRecordingTimer = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const handleStartVoiceRecording = async () => {
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        notifyMessage("Microphone Permission", "Enable microphone access to record voice messages.");
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording: created } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(created);
      setRecordingMs(0);
      stopRecordingTimer();
      recordingTimerRef.current = setInterval(() => {
        setRecordingMs((ms) => ms + 500);
      }, 500);
      triggerLightHaptic();
    } catch (err) {
      notifyMessage(
        "Voice Recording Unavailable",
        err instanceof Error ? err.message : "Could not start audio recording on this device."
      );
    }
  };

  const handleCancelVoiceRecording = async () => {
    stopRecordingTimer();
    const active = recording;
    setRecording(null);
    setRecordingMs(0);
    if (active) {
      try {
        await active.stopAndUnloadAsync();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  const handleSendVoiceRecording = async () => {
    stopRecordingTimer();
    const active = recording;
    const recordedDuration = Math.max(800, recordingMs);
    setRecording(null);
    setRecordingMs(0);
    if (!active) return;

    try {
      await active.stopAndUnloadAsync();
      const uri = active.getURI();
      if (!uri) {
        notifyMessage("Voice Note Failed", "No audio recording file was produced.");
        return;
      }
      await uploadAttachment.mutateAsync({
        attachmentType: "voice",
        file: {
          uri,
          mimeType: Platform.OS === "web" ? "audio/webm" : "audio/m4a",
          name: `voice_${Date.now()}.${Platform.OS === "web" ? "webm" : "m4a"}`,
        },
        durationMs: recordedDuration,
        replyToId: replyTarget?.id ?? null,
      });
      setReplyTarget(null);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err) {
      notifyMessage("Upload failed", err instanceof ApiError ? err.message : "Could not send voice note.");
    }
  };

  const handleRunSearch = async () => {
    const q = searchTerm.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const hits = await messagingApi.searchMessages(conversationId, q);
      setSearchResults(hits);
    } catch (err) {
      notifyMessage("Search error", err instanceof ApiError ? err.message : "Could not search messages.");
    } finally {
      setSearching(false);
    }
  };

  const subtitleText = useMemo(() => {
    if (typingPeerNames.length > 0) {
      return `${typingPeerNames[0]} is typing...`;
    }
    if (!convo) return "Private chat";
    if (convo.conversation_type === "group") {
      return `${convo.members.length} invited members`;
    }
    if (peerLiveStatus === "online") return "Online • AI translate ready";
    return peerLiveStatus ? peerLiveStatus : "Private 1:1";
  }, [convo, peerLiveStatus, typingPeerNames]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={["top", "bottom"]}>
      {/* Chat Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.surfaceElevated, borderBottomColor: theme.colors.border },
        ]}
      >
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/chats"))}
          hitSlop={10}
          accessibilityLabel="Back to chats"
        >
          <ArrowLeft size={21} color={theme.colors.textPrimary} />
        </Pressable>

        <Avatar
          name={convo?.title ?? "Chat"}
          uri={resolveMediaUrl(convo?.avatar_url)}
          size={40}
          status={toOnlineStatus(peerLiveStatus)}
          showStatusDot={convo?.conversation_type === "direct"}
        />

        <Pressable
          onPress={() => setShowLanguageModal(true)}
          style={styles.headerTitleBox}
          accessibilityLabel="Change chat translation languages"
        >
          <SaveraText variant="bodySemi" numberOfLines={1}>
            {convo?.title ?? "Conversation"}
          </SaveraText>
          <SaveraText
            variant="meta"
            tone={typingPeerNames.length > 0 ? "mint" : "secondary"}
            numberOfLines={1}
          >
            {subtitleText}
          </SaveraText>
        </Pressable>

        <View style={styles.headerActions}>
          {convo?.conversation_type === "direct" && convo.peer ? (
            <>
              <Pressable
                onPress={() => handleStartCall("voice")}
                disabled={startingCall}
                hitSlop={6}
                accessibilityLabel="Voice call"
              >
                <Phone size={18} color={theme.colors.mint} />
              </Pressable>
              <Pressable
                onPress={() => handleStartCall("video")}
                disabled={startingCall}
                hitSlop={6}
                accessibilityLabel="Video call"
              >
                <Video size={19} color={theme.colors.primary} />
              </Pressable>
            </>
          ) : null}

          <Pressable
            onPress={() => setShowLanguageModal(true)}
            hitSlop={6}
            accessibilityLabel="Choose spoken and target languages"
          >
            <Languages size={17} color={theme.colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setShowAutoTranslations((v) => !v);
            }}
            style={[
              styles.aiModeBtn,
              {
                backgroundColor: showAutoTranslations
                  ? theme.colors.primarySoft
                  : theme.colors.surfaceMuted,
                borderColor: showAutoTranslations ? theme.colors.primary : theme.colors.border,
              },
            ]}
            accessibilityLabel="Toggle AI translation view"
          >
            <Sparkles
              size={14}
              color={showAutoTranslations ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              setShowSearchBar((v) => {
                if (v) {
                  setSearchTerm("");
                  setSearchResults(null);
                }
                return !v;
              });
            }}
            hitSlop={8}
            accessibilityLabel="Search messages"
          >
            <Search size={18} color={theme.colors.textSecondary} />
          </Pressable>

          {convo ? (
            <>
              <Pressable
                onPress={() => pinConvo.mutate({ conversationId, enabled: !convo.is_pinned })}
                hitSlop={8}
                accessibilityLabel={convo.is_pinned ? "Unpin" : "Pin"}
              >
                <Pin
                  size={17}
                  color={convo.is_pinned ? theme.colors.primary : theme.colors.textSecondary}
                />
              </Pressable>
              <Pressable
                onPress={() => muteConvo.mutate({ conversationId, enabled: !convo.is_muted })}
                hitSlop={8}
                accessibilityLabel={convo.is_muted ? "Unmute" : "Mute"}
              >
                <BellOff
                  size={17}
                  color={convo.is_muted ? theme.colors.coral : theme.colors.textSecondary}
                />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>

      {/* Search Bar */}
      {showSearchBar ? (
        <View
          style={[
            styles.searchBarRow,
            { backgroundColor: theme.colors.surfaceElevated, borderBottomColor: theme.colors.border },
          ]}
        >
          <TextInput
            value={searchTerm}
            onChangeText={setSearchTerm}
            onSubmitEditing={() => {
              void handleRunSearch();
            }}
            placeholder="Search original or translated messages..."
            placeholderTextColor={theme.colors.textSecondary}
            style={[
              styles.searchInput,
              { color: theme.colors.textPrimary, fontFamily: theme.typography.body },
            ]}
          />
          <Pressable
            onPress={() => {
              void handleRunSearch();
            }}
            style={[styles.searchGoBtn, { backgroundColor: theme.colors.primary }]}
          >
            <SaveraText variant="meta" style={{ color: "#FFFFFF" }}>
              {searching ? "..." : "Find"}
            </SaveraText>
          </Pressable>
          <Pressable
            onPress={() => {
              setShowSearchBar(false);
              setSearchTerm("");
              setSearchResults(null);
            }}
            hitSlop={8}
          >
            <X size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
        {isLoading ? (
          <View style={styles.centerPad}>
            <LoadingState message="Decrypting & loading conversation..." />
          </View>
        ) : error ? (
          <View style={styles.centerPad}>
            <ErrorState
              message={error instanceof Error ? error.message : "Could not load messages."}
              onRetry={() => void refetch()}
            />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={displayedMessages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messagesList}
            ListHeaderComponent={
              hasOlder ? (
                <Pressable
                  onPress={() => {
                    void handleLoadOlder();
                  }}
                  style={[styles.loadOlderPill, { backgroundColor: theme.colors.surfaceElevated }]}
                >
                  <SaveraText variant="meta" tone="accent">
                    {loadingOlder ? "Loading older messages..." : "Load earlier messages"}
                  </SaveraText>
                </Pressable>
              ) : null
            }
            ListEmptyComponent={
              <GlassCard style={styles.emptyCard}>
                <Sparkles size={24} color={theme.colors.primary} />
                <SaveraText variant="h3" style={{ textAlign: "center" }}>
                  {searchResults ? "No matching messages" : "Multilingual Chat Ready"}
                </SaveraText>
                <SaveraText variant="caption" tone="secondary" style={{ textAlign: "center" }}>
                  {searchResults
                    ? "Try a different keyword across original or translated text."
                    : "Send a message in your native language — SAVERA keeps original text intact while translating for your friend."}
                </SaveraText>
                {!searchResults ? (
                  <View style={styles.promptRow}>
                    <Pressable
                      onPress={() => setDraftText("Hey! How was your day?")}
                      style={[styles.promptChip, { backgroundColor: theme.colors.primarySoft }]}
                    >
                      <SaveraText variant="meta" tone="accent">
                        "Hey! How was your day?"
                      </SaveraText>
                    </Pressable>
                    <Pressable
                      onPress={() => setDraftText("Hari ini menyenangkan, bagaimana harimu?")}
                      style={[styles.promptChip, { backgroundColor: theme.colors.primarySoft }]}
                    >
                      <SaveraText variant="meta" tone="accent">
                        "Hari ini menyenangkan..."
                      </SaveraText>
                    </Pressable>
                  </View>
                ) : null}
              </GlassCard>
            }
            renderItem={({ item }) => (
              <MessageBubble
                message={item}
                currentUser={currentUser}
                isGroup={convo?.conversation_type === "group"}
                showAutoTranslations={showAutoTranslations}
                isTranslating={Boolean(translatingIds[item.id])}
                translationError={translationErrors[item.id] ?? null}
                onTranslate={(msg, lang) => {
                  void handleTranslate(msg, lang);
                }}
                onToggleReaction={(msg, emoji) => {
                  toggleReaction.mutate({ messageId: msg.id, emoji });
                }}
                onOpenActions={(msg) => setSelectedActionMsg(msg)}
                onPreviewImage={(uri) => setPreviewImageUri(uri)}
              />
            )}
          />
        )}

        {/* Typing Bar */}
        {typingPeerNames.length > 0 ? (
          <View style={styles.typingStrip}>
            <AnimatedWaveform active barCount={5} height={14} color={theme.colors.mint} />
            <SaveraText variant="meta" tone="mint">
              {`${typingPeerNames.join(", ")} typing...`}
            </SaveraText>
          </View>
        ) : null}

        {/* Reply / Edit Banner */}
        {replyTarget || editingTarget ? (
          <View
            style={[
              styles.contextBanner,
              { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <SaveraText variant="meta" tone="accent">
                {editingTarget
                  ? "Editing original message"
                  : `Replying to ${replyTarget?.sender_name ?? "member"}`}
              </SaveraText>
              <SaveraText variant="caption" tone="secondary" numberOfLines={1}>
                {editingTarget?.original_text ??
                  replyTarget?.original_text ??
                  `[${replyTarget?.message_type ?? "attachment"}]`}
              </SaveraText>
            </View>
            <Pressable
              onPress={() => {
                setReplyTarget(null);
                setEditingTarget(null);
                if (editingTarget) setDraftText("");
              }}
              hitSlop={8}
            >
              <X size={18} color={theme.colors.textSecondary} />
            </Pressable>
          </View>
        ) : null}

        {/* Attachment Tray */}
        {showAttachTray ? (
          <View
            style={[
              styles.trayRow,
              { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.border },
            ]}
          >
            <Pressable
              onPress={() => {
                void handlePickMedia();
              }}
              style={styles.trayAction}
            >
              <View style={[styles.trayIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <ImageIcon size={18} color={theme.colors.primary} />
              </View>
              <SaveraText variant="meta">Photo / Video</SaveraText>
            </Pressable>

            <Pressable
              onPress={() => {
                void handlePickDocument();
              }}
              style={styles.trayAction}
            >
              <View style={[styles.trayIcon, { backgroundColor: "rgba(130, 230, 193, 0.16)" }]}>
                <FileText size={18} color={theme.colors.mint} />
              </View>
              <SaveraText variant="meta">Document</SaveraText>
            </Pressable>
          </View>
        ) : null}

        {/* Emoji Quick Tray */}
        {showEmojiTray ? (
          <View
            style={[
              styles.emojiTray,
              { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.border },
            ]}
          >
            {COMPOSER_EMOJIS.map((em) => (
              <Pressable
                key={em}
                onPress={() => handleDraftChange(`${draftText}${em}`)}
                style={styles.emojiTap}
              >
                <SaveraText variant="h2">{em}</SaveraText>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Composer or Active Voice Recorder */}
        {recording ? (
          <View
            style={[
              styles.composerBar,
              { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.border },
            ]}
          >
            <Pressable
              onPress={() => {
                void handleCancelVoiceRecording();
              }}
              style={[styles.iconCircle, { backgroundColor: "rgba(255, 120, 107, 0.16)" }]}
              accessibilityLabel="Discard voice message"
            >
              <Trash2 size={18} color={theme.colors.coral} />
            </Pressable>

            <View style={styles.recordingStatus}>
              <AnimatedWaveform active barCount={8} height={20} color={theme.colors.coral} />
              <SaveraText variant="bodySemi" tone="coral">
                {`Recording ${Math.floor(recordingMs / 1000)}s`}
              </SaveraText>
            </View>

            <Pressable
              onPress={() => {
                void handleSendVoiceRecording();
              }}
              style={[styles.sendBtn, { backgroundColor: theme.colors.primary }]}
              accessibilityLabel="Send voice message"
            >
              <Send size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : (
          <View
            style={[
              styles.composerBar,
              { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.border },
            ]}
          >
            <Pressable
              onPress={() => {
                setShowAttachTray((v) => !v);
                setShowEmojiTray(false);
              }}
              hitSlop={6}
              accessibilityLabel="Attachments"
            >
              <Paperclip
                size={20}
                color={showAttachTray ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                setShowEmojiTray((v) => !v);
                setShowAttachTray(false);
              }}
              hitSlop={6}
              accessibilityLabel="Emoji picker"
            >
              <Smile
                size={20}
                color={showEmojiTray ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Pressable>

            <TextInput
              value={draftText}
              onChangeText={handleDraftChange}
              placeholder={editingTarget ? "Edit your message..." : "Write a message..."}
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              onKeyPress={(e) => {
                if (
                  Platform.OS === "web" &&
                  (e.nativeEvent as { key?: string; shiftKey?: boolean }).key === "Enter" &&
                  !(e.nativeEvent as { shiftKey?: boolean }).shiftKey
                ) {
                  e.preventDefault?.();
                  void handleSendText();
                }
              }}
              style={[
                styles.composerInput,
                {
                  color: theme.colors.textPrimary,
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  fontFamily: theme.typography.body,
                },
              ]}
            />

            {draftText.trim().length > 0 ? (
              <Pressable
                onPress={() => {
                  void handleSendText();
                }}
                disabled={sendMessage.isPending || editMessage.isPending}
                style={[styles.sendBtn, { backgroundColor: theme.colors.primary }]}
                accessibilityLabel="Send message"
              >
                {sendMessage.isPending || editMessage.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Send size={18} color="#FFFFFF" />
                )}
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  void handleStartVoiceRecording();
                }}
                disabled={uploadAttachment.isPending}
                style={[styles.sendBtn, { backgroundColor: theme.colors.primarySoft }]}
                accessibilityLabel="Record voice message"
              >
                <Mic size={19} color={theme.colors.primary} />
              </Pressable>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      <MessageActionsModal
        message={selectedActionMsg}
        isMine={Boolean(selectedActionMsg && selectedActionMsg.sender_id === currentUser?.id)}
        onClose={() => setSelectedActionMsg(null)}
        onReact={(emoji) => {
          if (selectedActionMsg) {
            toggleReaction.mutate({ messageId: selectedActionMsg.id, emoji });
          }
        }}
        onReply={() => {
          if (selectedActionMsg) {
            setEditingTarget(null);
            setReplyTarget(selectedActionMsg);
          }
        }}
        onTranslate={() => {
          if (selectedActionMsg) {
            const target =
              selectedActionMsg.detected_language === currentUser?.preferred_translation_language
                ? currentUser?.native_language ?? "en"
                : currentUser?.preferred_translation_language ?? "id";
            void handleTranslate(selectedActionMsg, target);
          }
        }}
        onForward={() => {
          if (selectedActionMsg) setForwardingMsg(selectedActionMsg);
        }}
        onEdit={() => {
          if (selectedActionMsg?.original_text) {
            setReplyTarget(null);
            setEditingTarget(selectedActionMsg);
            setDraftText(selectedActionMsg.original_text);
          }
        }}
        onDelete={() => {
          if (!selectedActionMsg) return;
          const targetId = selectedActionMsg.id;
          confirmAction(
            "Delete Message",
            "This removes the message text and attachments for everyone in this chat.",
            "Delete",
            async () => {
              await deleteMessage.mutateAsync(targetId);
            }
          );
        }}
      />

      <ForwardPickerModal
        visible={Boolean(forwardingMsg)}
        conversations={allConversations?.items ?? []}
        currentConversationId={conversationId}
        onClose={() => setForwardingMsg(null)}
        onSelectConversation={(targetId) => {
          if (!forwardingMsg) return;
          const msgId = forwardingMsg.id;
          setForwardingMsg(null);
          forwardMessage.mutate(
            { messageId: msgId, targetConversationId: targetId },
            {
              onSuccess: () => notifyMessage("Forwarded", "Message forwarded to selected chat."),
              onError: (err) =>
                notifyMessage(
                  "Forward Failed",
                  err instanceof ApiError ? err.message : "Could not forward message."
                ),
            }
          );
        }}
      />

      <ImageLightboxModal uri={previewImageUri} onClose={() => setPreviewImageUri(null)} />

      <LanguageSetupModal
        visible={showLanguageModal}
        title="Chat Translation Languages"
        subtitle="Set the language you write/speak and the language incoming messages should translate into."
        spokenQuestion="1. What language do you write & speak?"
        targetQuestion="2. Translate incoming messages into:"
        initialSpoken={currentUser?.native_language ?? "en"}
        initialTarget={currentUser?.preferred_translation_language ?? "id"}
        busy={updateProfile.isPending}
        onConfirm={async ({ spokenLanguage, targetLanguage }) => {
          await updateProfile.mutateAsync({
            native_language: spokenLanguage,
            preferred_translation_language: targetLanguage,
          });
          setShowLanguageModal(false);
        }}
        onClose={() => setShowLanguageModal(false)}
      />

      <LanguageSetupModal
        visible={pendingCallType !== null}
        title={pendingCallType === "video" ? "Video Call Languages" : "Voice Call Languages"}
        subtitle={`Choose what language you speak and what language ${convo?.peer?.display_name ?? "your contact"}'s voice translates into.`}
        spokenQuestion="1. What language will you speak?"
        targetQuestion="2. Translate what you hear & read into:"
        initialSpoken={currentUser?.native_language ?? "en"}
        initialTarget={currentUser?.native_language ?? "en"}
        confirmLabel={pendingCallType === "video" ? "Start Video Call" : "Start Voice Call"}
        busy={startingCall}
        onConfirm={({ spokenLanguage, targetLanguage }) =>
          confirmStartCall(spokenLanguage, targetLanguage)
        }
        onClose={() => setPendingCallType(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerTitleBox: { flex: 1, gap: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  aiModeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 4 },
  searchGoBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  centerPad: { padding: 20, flex: 1 },
  messagesList: { paddingHorizontal: 14, paddingVertical: 14, gap: 4 },
  loadOlderPill: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 10,
  },
  emptyCard: {
    padding: 22,
    alignItems: "center",
    gap: 8,
    marginTop: 24,
  },
  promptRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 6,
  },
  promptChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  typingStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  contextBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  trayRow: {
    flexDirection: "row",
    gap: 20,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  trayAction: { alignItems: "center", gap: 4 },
  trayIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiTray: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  emojiTap: { padding: 4 },
  composerBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 15,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  recordingStatus: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 8,
  },
});
