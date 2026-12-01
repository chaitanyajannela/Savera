import * as Clipboard from "expo-clipboard";
import * as Speech from "expo-speech";
import {
  Check,
  CheckCheck,
  Copy,
  Eye,
  FileText,
  Film,
  Forward,
  MoreHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react-native";
import React, { useState } from "react";
import { Image, Linking, Pressable, StyleSheet, View } from "react-native";

import { VoiceAttachmentPlayer } from "@/components/chat/VoiceAttachmentPlayer";
import { SaveraText } from "@/components/ui/SaveraText";
import {
  findTranslationForLanguage,
  getViewerTargetLanguage,
} from "@/hooks/useMessagingQueries";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useSaveraTheme } from "@/theme";
import type { MessageAttachment, MessageItem, UserProfile } from "@/types/api";
import { triggerLightHaptic } from "@/utils/haptics";

interface MessageBubbleProps {
  message: MessageItem;
  currentUser: UserProfile | null;
  isGroup: boolean;
  showAutoTranslations: boolean;
  isTranslating?: boolean;
  translationError?: string | null;
  onTranslate: (message: MessageItem, targetLanguage: string) => void;
  onToggleReaction: (message: MessageItem, emoji: string) => void;
  onOpenActions: (message: MessageItem) => void;
  onPreviewImage: (uri: string) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toSpeechLocale(langCode: string): string {
  if (langCode === "id") return "id-ID";
  if (langCode === "en") return "en-US";
  return langCode;
}

function AttachmentView({
  attachment,
  isMine,
  onPreviewImage,
}: {
  attachment: MessageAttachment;
  isMine: boolean;
  onPreviewImage: (uri: string) => void;
}) {
  const theme = useSaveraTheme();
  const uri = resolveMediaUrl(attachment.storage_key);
  if (!uri) return null;

  if (attachment.attachment_type === "image") {
    return (
      <Pressable onPress={() => onPreviewImage(uri)} style={styles.imageWrap}>
        <Image source={{ uri }} style={styles.imagePreview} resizeMode="cover" />
      </Pressable>
    );
  }

  if (attachment.attachment_type === "voice") {
    return (
      <VoiceAttachmentPlayer
        uri={uri}
        durationMs={attachment.duration_ms}
        inverted={isMine}
      />
    );
  }

  const isVideo = attachment.attachment_type === "video";
  const Icon = isVideo ? Film : FileText;

  return (
    <Pressable
      onPress={() => {
        void Linking.openURL(uri);
      }}
      style={[
        styles.fileRow,
        {
          backgroundColor: isMine ? "rgba(255,255,255,0.16)" : theme.colors.surfaceMuted,
          borderRadius: theme.radii.md,
        },
      ]}
    >
      <Icon size={20} color={isMine ? "#FFFFFF" : theme.colors.primary} />
      <View style={styles.fileInfo}>
        <SaveraText
          variant="bodySemi"
          numberOfLines={1}
          style={{ color: isMine ? "#FFFFFF" : theme.colors.textPrimary }}
        >
          {attachment.file_name}
        </SaveraText>
        <SaveraText
          variant="meta"
          style={{ color: isMine ? "#E0DBFF" : theme.colors.textSecondary }}
        >
          {`${attachment.attachment_type.toUpperCase()} • ${formatBytes(attachment.file_size_bytes)}`}
        </SaveraText>
      </View>
    </Pressable>
  );
}

export function MessageBubble({
  message,
  currentUser,
  isGroup,
  showAutoTranslations,
  isTranslating = false,
  translationError = null,
  onTranslate,
  onToggleReaction,
  onOpenActions,
  onPreviewImage,
}: MessageBubbleProps) {
  const theme = useSaveraTheme();
  const [showOriginalOnly, setShowOriginalOnly] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const isMine = Boolean(currentUser?.id && message.sender_id === currentUser.id);
  const isDeleted = Boolean(message.deleted_at);
  const targetLang = getViewerTargetLanguage(currentUser, message.detected_language);
  const matchedTranslation = findTranslationForLanguage(message.translations, targetLang);
  const fallbackTranslation = message.translations[0] ?? null;
  const activeTranslation = matchedTranslation ?? (!isMine ? fallbackTranslation : null);

  const hasText = Boolean(message.original_text && message.original_text.trim().length > 0);
  const canTranslate =
    !isDeleted &&
    hasText &&
    (!message.detected_language || message.detected_language !== targetLang);
  const shouldShowTranslationPrimary =
    showAutoTranslations &&
    !showOriginalOnly &&
    Boolean(activeTranslation) &&
    !isMine;

  const handleCopyTranslation = async () => {
    const textToCopy = activeTranslation?.translated_text ?? message.original_text;
    if (!textToCopy) return;
    await Clipboard.setStringAsync(textToCopy);
    triggerLightHaptic();
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1500);
  };

  const handleSpeakTranslation = () => {
    const textToSpeak = activeTranslation?.translated_text ?? message.original_text;
    const langCode = activeTranslation?.target_language ?? message.detected_language ?? "en";
    if (!textToSpeak) return;
    Speech.stop();
    Speech.speak(textToSpeak, { language: toSpeechLocale(langCode), rate: 0.98 });
  };

  const bubbleBg = isMine
    ? theme.colors.primary
    : theme.isDark
      ? theme.colors.surfaceElevated
      : "#FFFFFF";
  const bubbleBorder = isMine ? "transparent" : theme.colors.border;
  const primaryTextColor = isMine ? "#FFFFFF" : theme.colors.textPrimary;
  const secondaryTextColor = isMine ? "#DFD8FF" : theme.colors.textSecondary;

  return (
    <View style={[styles.wrapper, isMine ? styles.alignRight : styles.alignLeft]}>
      {!isMine && isGroup ? (
        <SaveraText variant="meta" tone="accent" style={styles.senderLabel}>
          {message.sender_name}
        </SaveraText>
      ) : null}

      <View style={[styles.bubbleRow, isMine ? styles.rowReverse : styles.rowNormal]}>
        <Pressable
          onLongPress={() => {
            triggerLightHaptic();
            onOpenActions(message);
          }}
          style={[
            styles.bubble,
            {
              backgroundColor: bubbleBg,
              borderColor: bubbleBorder,
              borderWidth: isMine ? 0 : 1,
              borderRadius: theme.radii.lg,
              borderBottomRightRadius: isMine ? 6 : theme.radii.lg,
              borderBottomLeftRadius: isMine ? theme.radii.lg : 6,
            },
          ]}
        >
          {message.forwarded_from_id ? (
            <View style={styles.forwardedRow}>
              <Forward size={12} color={secondaryTextColor} />
              <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                Forwarded
              </SaveraText>
            </View>
          ) : null}

          {message.reply_to ? (
            <View
              style={[
                styles.replyBox,
                {
                  backgroundColor: isMine
                    ? "rgba(255,255,255,0.14)"
                    : theme.colors.surfaceMuted,
                  borderLeftColor: isMine ? "#82E6C1" : theme.colors.primary,
                },
              ]}
            >
              <SaveraText
                variant="meta"
                numberOfLines={1}
                style={{ color: isMine ? "#82E6C1" : theme.colors.primary }}
              >
                {message.reply_to.sender_name}
              </SaveraText>
              <SaveraText
                variant="caption"
                numberOfLines={2}
                style={{ color: secondaryTextColor }}
              >
                {message.reply_to.is_deleted
                  ? "Message deleted"
                  : message.reply_to.original_text || `[${message.reply_to.message_type}]`}
              </SaveraText>
            </View>
          ) : null}

          {isDeleted ? (
            <SaveraText
              variant="body"
              style={[styles.deletedText, { color: secondaryTextColor }]}
            >
              This message was deleted.
            </SaveraText>
          ) : (
            <>
              {message.attachments.map((att) => (
                <AttachmentView
                  key={att.id}
                  attachment={att}
                  isMine={isMine}
                  onPreviewImage={onPreviewImage}
                />
              ))}

              {hasText ? (
                shouldShowTranslationPrimary && activeTranslation ? (
                  <View style={styles.translationStack}>
                    <View
                      style={[
                        styles.aiTag,
                        {
                          backgroundColor: theme.isDark
                            ? "rgba(121, 92, 255, 0.22)"
                            : "rgba(121, 92, 255, 0.12)",
                        },
                      ]}
                    >
                      <Sparkles size={11} color={theme.colors.primary} />
                      <SaveraText variant="meta" tone="accent">
                        {`${activeTranslation.source_language.toUpperCase()} → ${activeTranslation.target_language.toUpperCase()}`}
                      </SaveraText>
                    </View>
                    <SaveraText variant="body" style={{ color: primaryTextColor }}>
                      {activeTranslation.translated_text}
                    </SaveraText>
                    <View
                      style={[
                        styles.originalSubCard,
                        { borderTopColor: theme.colors.border },
                      ]}
                    >
                      <SaveraText variant="meta" tone="secondary">
                        {`Original (${(message.detected_language ?? activeTranslation.source_language).toUpperCase()})`}
                      </SaveraText>
                      <SaveraText variant="caption" tone="secondary">
                        {message.original_text}
                      </SaveraText>
                    </View>
                  </View>
                ) : (
                  <View style={styles.translationStack}>
                    <SaveraText variant="body" style={{ color: primaryTextColor }}>
                      {message.original_text}
                    </SaveraText>
                    {activeTranslation && showAutoTranslations && !showOriginalOnly ? (
                      <View
                        style={[
                          styles.originalSubCard,
                          {
                            borderTopColor: isMine
                              ? "rgba(255,255,255,0.22)"
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                          {`Translated (${activeTranslation.source_language.toUpperCase()} → ${activeTranslation.target_language.toUpperCase()})`}
                        </SaveraText>
                        <SaveraText variant="caption" style={{ color: primaryTextColor }}>
                          {activeTranslation.translated_text}
                        </SaveraText>
                      </View>
                    ) : null}
                  </View>
                )
              ) : null}

              {translationError ? (
                <SaveraText variant="meta" tone="coral" style={styles.errorText}>
                  {translationError}
                </SaveraText>
              ) : null}

              {!isDeleted && hasText ? (
                <View style={styles.utilityRow}>
                  {activeTranslation ? (
                    <Pressable
                      onPress={() => setShowOriginalOnly((prev) => !prev)}
                      style={styles.utilityBtn}
                    >
                      <Eye size={12} color={secondaryTextColor} />
                      <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                        {showOriginalOnly ? "Show Translation" : "Original"}
                      </SaveraText>
                    </Pressable>
                  ) : canTranslate ? (
                    <Pressable
                      disabled={isTranslating}
                      onPress={() => onTranslate(message, targetLang)}
                      style={styles.utilityBtn}
                    >
                      <Sparkles size={12} color={isMine ? "#82E6C1" : theme.colors.primary} />
                      <SaveraText
                        variant="meta"
                        style={{ color: isMine ? "#82E6C1" : theme.colors.primary }}
                      >
                        {isTranslating ? "Translating..." : `Translate → ${targetLang.toUpperCase()}`}
                      </SaveraText>
                    </Pressable>
                  ) : null}

                  {activeTranslation ? (
                    <>
                      <Pressable onPress={handleSpeakTranslation} style={styles.utilityBtn}>
                        <Volume2 size={12} color={secondaryTextColor} />
                        <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                          Listen
                        </SaveraText>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          void handleCopyTranslation();
                        }}
                        style={styles.utilityBtn}
                      >
                        <Copy size={12} color={secondaryTextColor} />
                        <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                          {copiedId ? "Copied" : "Copy"}
                        </SaveraText>
                      </Pressable>
                    </>
                  ) : null}
                </View>
              ) : null}
            </>
          )}

          <View style={styles.footerRow}>
            {message.detected_language && !isDeleted ? (
              <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                {message.detected_language.toUpperCase()}
              </SaveraText>
            ) : null}
            {message.is_edited && !isDeleted ? (
              <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
                • edited
              </SaveraText>
            ) : null}
            <SaveraText variant="meta" style={{ color: secondaryTextColor }}>
              {formatMessageTime(message.created_at)}
            </SaveraText>
            {isMine && !isDeleted ? (
              message.is_read_by_peer ? (
                <CheckCheck size={14} color="#82E6C1" />
              ) : message.delivered_at ? (
                <CheckCheck size={14} color="#E0DBFF" />
              ) : (
                <Check size={14} color="#DFD8FF" />
              )
            ) : null}
          </View>
        </Pressable>

        {!isDeleted ? (
          <Pressable
            onPress={() => onOpenActions(message)}
            hitSlop={8}
            style={styles.moreBtn}
            accessibilityLabel="Message actions"
          >
            <MoreHorizontal size={16} color={theme.colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {!isDeleted && message.reactions.length > 0 ? (
        <View style={[styles.reactionRow, isMine ? styles.alignRight : styles.alignLeft]}>
          {message.reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onToggleReaction(message, r.emoji)}
              style={[
                styles.reactionPill,
                {
                  backgroundColor: r.reacted_by_me
                    ? theme.colors.primarySoft
                    : theme.colors.surfaceElevated,
                  borderColor: r.reacted_by_me ? theme.colors.primary : theme.colors.border,
                },
              ]}
            >
              <SaveraText variant="caption">
                {`${r.emoji} ${r.count}`}
              </SaveraText>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 4,
    gap: 4,
  },
  alignRight: {
    alignItems: "flex-end",
  },
  alignLeft: {
    alignItems: "flex-start",
  },
  senderLabel: {
    marginLeft: 6,
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "88%",
  },
  rowNormal: {
    flexDirection: "row",
  },
  rowReverse: {
    flexDirection: "row-reverse",
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
    minWidth: 110,
    flexShrink: 1,
  },
  moreBtn: {
    padding: 4,
  },
  forwardedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  replyBox: {
    borderLeftWidth: 3,
    paddingLeft: 8,
    paddingVertical: 4,
    paddingRight: 8,
    borderRadius: 8,
    gap: 2,
  },
  deletedText: {
    fontStyle: "italic",
  },
  imageWrap: {
    borderRadius: 12,
    overflow: "hidden",
  },
  imagePreview: {
    width: 220,
    height: 165,
    borderRadius: 12,
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
  },
  fileInfo: {
    flex: 1,
    gap: 2,
  },
  translationStack: {
    gap: 6,
  },
  aiTag: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  originalSubCard: {
    borderTopWidth: 1,
    paddingTop: 6,
    gap: 2,
  },
  utilityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 2,
  },
  utilityBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  errorText: {
    marginTop: 2,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 5,
    marginTop: 2,
  },
  reactionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginHorizontal: 4,
  },
  reactionPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
});
