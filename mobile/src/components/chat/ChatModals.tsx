import { Forward, Languages, Pencil, Reply, Trash2, X } from "lucide-react-native";
import React from "react";
import { FlatList, Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { GlassCard } from "@/components/ui/GlassCard";
import { SaveraText } from "@/components/ui/SaveraText";
import { resolveMediaUrl } from "@/services/messagingApi";
import { useSaveraTheme } from "@/theme";
import type { ConversationItem, MessageItem } from "@/types/api";

const QUICK_EMOJIS = ["❤️", "👍", "😂", "😮", "🙏", "🔥"];

interface MessageActionsModalProps {
  message: MessageItem | null;
  isMine: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onTranslate: () => void;
  onForward: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function MessageActionsModal({
  message,
  isMine,
  onClose,
  onReact,
  onReply,
  onTranslate,
  onForward,
  onEdit,
  onDelete,
}: MessageActionsModalProps) {
  const theme = useSaveraTheme();

  return (
    <Modal visible={Boolean(message)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.xl,
            },
          ]}
        >
          <View style={styles.emojiRow}>
            {QUICK_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => {
                  onReact(emoji);
                  onClose();
                }}
                style={[styles.emojiPill, { backgroundColor: theme.colors.surfaceMuted }]}
              >
                <SaveraText variant="h2">{emoji}</SaveraText>
              </Pressable>
            ))}
          </View>

          <View style={styles.actionList}>
            <Pressable
              onPress={() => {
                onReply();
                onClose();
              }}
              style={styles.actionRow}
            >
              <Reply size={18} color={theme.colors.primary} />
              <SaveraText variant="bodySemi">Reply</SaveraText>
            </Pressable>

            {message?.original_text ? (
              <Pressable
                onPress={() => {
                  onTranslate();
                  onClose();
                }}
                style={styles.actionRow}
              >
                <Languages size={18} color={theme.colors.mint} />
                <SaveraText variant="bodySemi">Translate Message</SaveraText>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => {
                onClose();
                onForward();
              }}
              style={styles.actionRow}
            >
              <Forward size={18} color={theme.colors.lavender} />
              <SaveraText variant="bodySemi">Forward to Chat</SaveraText>
            </Pressable>

            {isMine && message?.message_type === "text" ? (
              <Pressable
                onPress={() => {
                  onEdit();
                  onClose();
                }}
                style={styles.actionRow}
              >
                <Pencil size={18} color={theme.colors.textPrimary} />
                <SaveraText variant="bodySemi">Edit Original Text</SaveraText>
              </Pressable>
            ) : null}

            {isMine ? (
              <Pressable
                onPress={() => {
                  onClose();
                  onDelete();
                }}
                style={styles.actionRow}
              >
                <Trash2 size={18} color={theme.colors.coral} />
                <SaveraText variant="bodySemi" tone="coral">
                  Delete Message
                </SaveraText>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

interface ForwardPickerModalProps {
  visible: boolean;
  conversations: ConversationItem[];
  currentConversationId: string;
  onSelectConversation: (targetConversationId: string) => void;
  onClose: () => void;
}

export function ForwardPickerModal({
  visible,
  conversations,
  currentConversationId,
  onSelectConversation,
  onClose,
}: ForwardPickerModalProps) {
  const theme = useSaveraTheme();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.fullModal, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.modalHeader, { borderBottomColor: theme.colors.border }]}>
          <SaveraText variant="h2">Forward To</SaveraText>
          <Pressable onPress={onClose} hitSlop={10}>
            <X size={22} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <FlatList
          data={conversations.filter((c) => c.id !== currentConversationId)}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.forwardList}
          ListEmptyComponent={
            <SaveraText variant="caption" tone="secondary" style={styles.emptyForward}>
              Start another private conversation first to forward messages to it.
            </SaveraText>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => onSelectConversation(item.id)}>
              <GlassCard style={styles.forwardRow}>
                <Avatar name={item.title} uri={resolveMediaUrl(item.avatar_url)} size={42} />
                <View style={{ flex: 1 }}>
                  <SaveraText variant="bodySemi" numberOfLines={1}>
                    {item.title}
                  </SaveraText>
                  <SaveraText variant="caption" tone="secondary">
                    {item.conversation_type === "group" ? "Private Group" : "Direct 1:1"}
                  </SaveraText>
                </View>
              </GlassCard>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

export function ImageLightboxModal({
  uri,
  onClose,
}: {
  uri: string | null;
  onClose: () => void;
}) {
  return (
    <Modal visible={Boolean(uri)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.lightboxRoot}>
        <Pressable onPress={onClose} style={styles.lightboxClose}>
          <X size={24} color="#FFFFFF" />
        </Pressable>
        {uri ? <Image source={{ uri }} style={styles.lightboxImg} resizeMode="contain" /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(17, 18, 26, 0.58)",
    justifyContent: "flex-end",
    padding: 16,
  },
  sheet: {
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  emojiRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  emojiPill: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  actionList: {
    gap: 4,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  fullModal: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  forwardList: { padding: 20, gap: 10 },
  forwardRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  emptyForward: { textAlign: "center", marginTop: 40 },
  lightboxRoot: {
    flex: 1,
    backgroundColor: "rgba(10, 10, 16, 0.94)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  lightboxClose: {
    position: "absolute",
    top: 48,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  lightboxImg: {
    width: "100%",
    height: "80%",
  },
});
