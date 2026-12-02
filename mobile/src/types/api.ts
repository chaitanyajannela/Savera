export type TranslationMode =
  | "voice_translation"
  | "voice_and_subtitles"
  | "original_and_subtitles";

export type ThemePreference = "light" | "dark" | "system";
export type OnlineStatus = "online" | "away" | "in_call" | "offline";

export interface UserPreferences {
  default_translation_mode: TranslationMode;
  auto_translate_messages: boolean;
  auto_translate_calls: boolean;
  ai_audio_processing_consent: boolean;
  retain_call_transcripts: boolean;
  show_online_status: boolean;
  show_last_seen: boolean;
  read_receipts_enabled: boolean;
  push_messages_enabled: boolean;
  push_calls_enabled: boolean;
  push_friend_requests_enabled: boolean;
  theme_mode: ThemePreference;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  country: string;
  native_language: string;
  preferred_translation_language: string;
  bio: string | null;
  is_email_verified: boolean;
  online_status: OnlineStatus;
  last_seen_at: string | null;
  created_at: string;
  preferences: UserPreferences;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface AuthResponse {
  user: UserProfile;
  tokens: TokenPair;
  email_verification_required: boolean;
}

export interface DemoProfileOption {
  username: string;
  email: string;
  display_name: string;
  country: string;
  native_language: string;
  preferred_translation_language: string;
  bio: string;
  password: string;
}

export interface LanguageCapability {
  code: string;
  name: string;
  native_name: string;
  flag_emoji: string;
  release_tier: "initial" | "planned";
  profile_selectable: boolean;
  stt_verified: boolean;
  mt_verified: boolean;
  tts_verified: boolean;
  is_live_translation_ready: boolean;
}

export interface LanguageListResponse {
  languages: LanguageCapability[];
  google_oauth_enabled: boolean;
}

export interface FriendSummary {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  native_language: string;
  preferred_translation_language: string;
  online_status: OnlineStatus;
  last_seen_at: string | null;
}

export interface ConversationSummary {
  id: string;
  conversation_type: string;
  title: string;
  avatar_url: string | null;
  unread_count: number;
  is_pinned: boolean;
  last_message_at: string | null;
  last_message_preview: string | null;
}

export interface CallSummary {
  id: string;
  call_type: "voice" | "video";
  status: string;
  peer_name: string;
  peer_avatar_url: string | null;
  ai_translation_enabled: boolean;
  duration_seconds: number | null;
  started_at: string;
}

export interface ActivityItem {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface HomeSummary {
  online_friends: FriendSummary[];
  recent_conversations: ConversationSummary[];
  recent_calls: CallSummary[];
  missed_calls_count: number;
  unread_notifications_count: number;
  recent_activity: ActivityItem[];
  total_contacts_count: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface BlockedUserItem {
  id: string;
  blocked_user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  reason: string | null;
  created_at: string;
}

export interface UserLookup {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  country: string;
  native_language: string;
  preferred_translation_language: string;
  online_status: OnlineStatus | string;
  last_seen_at: string | null;
}

export interface ConversationMember {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: string;
  native_language: string;
  preferred_translation_language: string;
  online_status: OnlineStatus | string;
  last_seen_at: string | null;
  last_read_message_id: string | null;
}

export interface MessageAttachment {
  id: string;
  attachment_type: "image" | "video" | "voice" | "file" | string;
  storage_key: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
}

export interface MessageReactionSummary {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
}

export interface MessageTranslation {
  source_language: string;
  target_language: string;
  translated_text: string;
  provider_name: string;
  created_at: string;
}

export interface MessageReplyPreview {
  id: string;
  sender_id: string | null;
  sender_name: string;
  message_type: string;
  original_text: string | null;
  is_deleted: boolean;
}

export interface MessageItem {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_avatar_url: string | null;
  reply_to: MessageReplyPreview | null;
  forwarded_from_id: string | null;
  message_type: "text" | "image" | "video" | "voice" | "file" | string;
  original_text: string | null;
  detected_language: string | null;
  client_message_id: string | null;
  is_edited: boolean;
  edited_at: string | null;
  delivered_at: string | null;
  deleted_at: string | null;
  created_at: string;
  translations: MessageTranslation[];
  attachments: MessageAttachment[];
  reactions: MessageReactionSummary[];
  is_read_by_peer: boolean;
}

export interface ConversationItem {
  id: string;
  conversation_type: "direct" | "group";
  title: string;
  avatar_url: string | null;
  is_pinned: boolean;
  is_muted: boolean;
  unread_count: number;
  last_message_at: string | null;
  last_message: MessageItem | null;
  peer: UserLookup | null;
  members: ConversationMember[];
}

export interface TranslateMessageResponse {
  message_id: string;
  status: "translated" | "same_language" | "unavailable";
  translation: MessageTranslation | null;
  error_detail: string | null;
}

export interface FriendRequestItem {
  id: string;
  sender: UserLookup;
  receiver: UserLookup;
  status: "pending" | "accepted" | "rejected" | "cancelled" | string;
  note: string | null;
  responded_at: string | null;
  created_at: string;
}

export interface ContactsOverview {
  friends: FriendSummary[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests: FriendRequestItem[];
  blocked_users: BlockedUserItem[];
}

export interface NotificationItem {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  payload_json: Record<string, unknown> | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface IceServerConfig {
  urls: string[];
  username: string | null;
  credential: string | null;
}

export interface CallParticipantInfo {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: string;
  participant_status: string;
  spoken_language: string;
  target_language: string;
  translation_mode: TranslationMode | string;
  avg_e2e_latency_ms: number | null;
  joined_at: string | null;
  left_at: string | null;
}

export interface CallDetail {
  id: string;
  conversation_id: string | null;
  initiator_id: string | null;
  call_type: "voice" | "video" | string;
  status: "ringing" | "active" | "ended" | "missed" | "rejected" | "failed" | string;
  ai_translation_enabled: boolean;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  ice_servers: IceServerConfig[];
  participants: CallParticipantInfo[];
  peer: UserLookup | null;
}

export interface ReplaySubtitleResponse {
  audio_base64: string;
  format: string;
  sample_rate_hz: number;
  language_code: string;
  processing_ms: number;
}

export interface CallLatencyMetrics {
  vad_ms: number;
  stt_ms: number;
  lang_id_ms: number;
  mt_ms: number;
  tts_ms: number;
  total_e2e_ms: number;
}

export interface LiveSubtitleEntry {
  utterance_id: string;
  seq: number;
  speaker_id: string;
  is_mine: boolean;
  original_text: string;
  translated_text: string;
  source_language: string;
  target_language: string;
  mode: TranslationMode | string;
  latency: CallLatencyMetrics;
  timestamp: string;
}

export type ChatWsEvent =
  | { type: "pong" }
  | { type: "message.created"; conversation_id: string; message: MessageItem }
  | { type: "message.updated"; conversation_id: string; message: MessageItem }
  | {
      type: "message.deleted";
      conversation_id: string;
      message_id: string;
      deleted_at: string | null;
    }
  | {
      type: "message.reaction";
      conversation_id: string;
      message_id: string;
      reactions: MessageReactionSummary[];
    }
  | {
      type: "message.delivered";
      conversation_id: string;
      message_ids: string[];
      delivered_at: string;
    }
  | {
      type: "message.read";
      conversation_id: string;
      reader_id: string;
      last_read_message_id: string | null;
    }
  | {
      type: "message.translated";
      conversation_id: string;
      message_id: string;
      translation: MessageTranslation;
    }
  | {
      type: "typing.start" | "typing.stop";
      conversation_id: string;
      user_id: string;
    }
  | {
      type: "presence.updated";
      user_id: string;
      online_status: OnlineStatus | string;
      last_seen_at: string | null;
    }
  | { type: "friend_request.received"; request: FriendRequestItem }
  | { type: "friend_request.responded"; request: FriendRequestItem }
  | { type: "call.invite"; call: CallDetail }
  | { type: "call.accepted"; call: CallDetail }
  | { type: "call.ended"; call: CallDetail }
  | { type: "call.settings_updated"; call: CallDetail }
  | {
      type: "call.sdp";
      call_id: string;
      sender_id: string;
      description: { type: string; sdp: string };
    }
  | {
      type: "call.ice";
      call_id: string;
      sender_id: string;
      candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
    }
  | {
      type: "call.media_state" | "call.quality" | "call.ringing";
      call_id: string;
      sender_id?: string;
      [key: string]: unknown;
    }
  | {
      type: "call.subtitle";
      call_id: string;
      utterance_id: string;
      seq: number;
      speaker_id: string;
      original_text: string;
      translated_text: string;
      source_language: string;
      target_language: string;
      mode: TranslationMode | string;
      latency: CallLatencyMetrics;
    }
  | {
      type: "call.subtitle_echo";
      call_id: string;
      utterance_id: string;
      seq: number;
      original_text: string;
      translated_text: string;
      source_language: string;
      target_language: string;
      latency: CallLatencyMetrics;
    }
  | {
      type: "call.translated_audio";
      call_id: string;
      utterance_id: string;
      seq: number;
      epoch: number;
      speaker_id: string;
      audio_base64: string;
      format: string;
      sample_rate_hz: number;
      source_language: string;
      target_language: string;
      latency: CallLatencyMetrics;
    }
  | {
      type: "call.translation_fallback";
      call_id: string;
      speaker_id: string;
      stage: string;
      reason: string;
      fallback_to_original_audio: boolean;
    };
