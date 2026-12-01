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
