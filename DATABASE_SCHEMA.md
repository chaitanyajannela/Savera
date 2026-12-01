# SAVERA — Database Schema

SAVERA uses a normalized **PostgreSQL 16** relational database managed via **SQLAlchemy 2.0** and **Alembic**.
All primary keys are **UUIDv4**, foreign keys use explicit `ON DELETE` policies, timestamps use timezone-aware `TIMESTAMP WITH TIME ZONE` (`UTC`), and hot query paths are indexed.

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--|| user_preferences : has
    users ||--o{ user_devices : registers
    users ||--o{ refresh_tokens : holds
    users ||--o{ auth_tokens : receives
    users ||--o{ friendships : participates
    users ||--o{ friend_requests : sends_receives
    users ||--o{ blocked_users : blocks
    users ||--o{ user_reports : reports
    users ||--o{ conversation_members : joins
    conversations ||--o{ conversation_members : contains
    conversations ||--o{ messages : contains
    messages ||--o{ message_translations : has
    messages ||--o{ message_attachments : has
    messages ||--o{ message_reactions : has
    conversations ||--o{ calls : hosts
    calls ||--o{ call_participants : includes
    calls ||--o{ call_events : logs
    users ||--o{ notifications : receives
```

---

## 2. Core Tables (All 16 Required Tables + Auth Token Tables)

### 2.1 `users`
Stores core user identity, authentication credentials, and language profile.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | Default `uuid4()` |
| `email` | `VARCHAR(320)` | `NOT NULL, UNIQUE` | Lowercased normalized email |
| `username` | `VARCHAR(32)` | `NOT NULL, UNIQUE` | Lowercased alphanumeric/underscore handle |
| `display_name` | `VARCHAR(80)` | `NOT NULL` | |
| `password_hash` | `VARCHAR(255)` | `NULL` | Null only for pure OAuth accounts |
| `google_sub` | `VARCHAR(255)` | `NULL, UNIQUE` | Verified Google OAuth subject ID |
| `avatar_url` | `VARCHAR(512)` | `NULL` | |
| `country` | `VARCHAR(100)` | `NOT NULL` | ISO country name or code |
| `native_language` | `VARCHAR(16)` | `NOT NULL` | e.g. `en`, `id` |
| `preferred_translation_language` | `VARCHAR(16)` | `NOT NULL` | e.g. `id`, `en` |
| `bio` | `VARCHAR(300)` | `NULL` | Optional personal bio |
| `is_email_verified` | `BOOLEAN` | `NOT NULL, DEFAULT false` | |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `online_status` | `VARCHAR(16)` | `NOT NULL, DEFAULT 'offline'` | `online`, `away`, `in_call`, `offline` |
| `last_seen_at` | `TIMESTAMPTZ` | `NULL` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft/scheduled deletion audit marker |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | |

Indexes: `ix_users_email`, `ix_users_username`, `ix_users_online_status`.

---

### 2.2 `user_preferences`
1:1 normalized table storing user privacy, notifications, appearance, and AI translation defaults.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `user_id` | `UUID` | PK, FK → `users.id` (`CASCADE`) | |
| `default_translation_mode` | `VARCHAR(32)` | `NOT NULL, DEFAULT 'voice_and_subtitles'` | `voice_translation`, `voice_and_subtitles`, `original_and_subtitles` |
| `auto_translate_messages` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `auto_translate_calls` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `ai_audio_processing_consent` | `BOOLEAN` | `NOT NULL, DEFAULT true` | Explicit disclosure flag |
| `retain_call_transcripts` | `BOOLEAN` | `NOT NULL, DEFAULT false` | Never retain unnecessarily by default |
| `show_online_status` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `show_last_seen` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `read_receipts_enabled` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `push_messages_enabled` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `push_calls_enabled` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `push_friend_requests_enabled` | `BOOLEAN` | `NOT NULL, DEFAULT true` | |
| `theme_mode` | `VARCHAR(16)` | `NOT NULL, DEFAULT 'system'` | `light`, `dark`, `system` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | |

---

### 2.3 `user_devices`
Tracks registered devices, push notification tokens, and platform metadata.

| Column | Type | Constraints |
|---|---|---|
| `id` | `UUID` | PK |
| `user_id` | `UUID` | `NOT NULL`, FK → `users.id` (`CASCADE`) |
| `device_identifier` | `VARCHAR(128)` | `NOT NULL` |
| `platform` | `VARCHAR(24)` | `NOT NULL` (`android`, `ios`, `web`) |
| `device_name` | `VARCHAR(120)` | `NULL` |
| `app_version` | `VARCHAR(32)` | `NULL` |
| `push_token` | `VARCHAR(512)` | `NULL` |
| `last_active_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` |

Unique constraint: `(user_id, device_identifier)`.

---

### 2.4 `refresh_tokens` & `auth_tokens`
- **`refresh_tokens`**: Supports secure JWT refresh token rotation (`token_hash`, `family_id`, `replaced_by_id`, `revoked_at`, `expires_at`, `device_id`). Reuse of a revoked token revokes the entire family.
- **`auth_tokens`**: Single-use expiring tokens (`token_hash`, `purpose` in `['email_verification', 'password_reset']`, `expires_at`, `used_at`).

---

### 2.5 `friendships`
Stores confirmed bidirectional private connections (`user_low_id < user_high_id` canonical check constraint prevents duplicate reciprocal rows).

| Column | Type | Constraints |
|---|---|---|
| `id` | `UUID` | PK |
| `user_low_id` | `UUID` | `NOT NULL`, FK → `users.id` (`CASCADE`) |
| `user_high_id` | `UUID` | `NOT NULL`, FK → `users.id` (`CASCADE`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` |

Constraints: `UNIQUE(user_low_id, user_high_id)`, `CHECK(user_low_id <> user_high_id)`.

---

### 2.6 `friend_requests`
Stores pending, accepted, rejected, or cancelled friend invitations.

| Column | Type | Constraints |
|---|---|---|
| `id` | `UUID` | PK |
| `sender_id` | `UUID` | `NOT NULL`, FK → `users.id` (`CASCADE`) |
| `receiver_id` | `UUID` | `NOT NULL`, FK → `users.id` (`CASCADE`) |
| `status` | `VARCHAR(16)` | `NOT NULL, DEFAULT 'pending'` (`pending`, `accepted`, `rejected`, `cancelled`) |
| `note` | `VARCHAR(200)` | `NULL` |
| `responded_at` | `TIMESTAMPTZ` | `NULL` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` |

---

### 2.7 `blocked_users` & `user_reports`
- **`blocked_users`**: `(id, blocker_id, blocked_id, reason, created_at)` with `UNIQUE(blocker_id, blocked_id)`.
- **`user_reports`**: `(id, reporter_id, reported_user_id, category, details, status, created_at)` for safety abuse handling.

---

### 2.8 `conversations` & `conversation_members`
- **`conversations`**: Private 1:1 (`direct`) or private invited group (`group`) chats only. Columns: `id`, `conversation_type`, `direct_pair_key` (unique nullable key for 1:1 deduplication), `title`, `avatar_url`, `created_by`, `last_message_at`, `created_at`, `updated_at`.
- **`conversation_members`**: `id`, `conversation_id` (`CASCADE`), `user_id` (`CASCADE`), `role` (`owner`, `admin`, `member`), `is_pinned`, `is_muted`, `last_read_message_id` (`SET NULL`), `unread_count`, `joined_at`, `left_at`.

---

### 2.9 `messages`, `message_translations`, `message_attachments`, `message_reactions`
- **`messages`**: Preserves immutable `original_text` separately from translations (`id`, `conversation_id`, `sender_id` (`SET NULL`), `reply_to_id` (`SET NULL`), `forwarded_from_id` (`SET NULL`), `message_type` (`text`, `voice`, `image`, `video`, `file`, `system`), `original_text`, `detected_language`, `client_message_id`, `is_edited`, `edited_at`, `delivered_at`, `deleted_at`, `created_at`). Indexed on `(sender_id, client_message_id)` via `ix_messages_sender_client_id` (Alembic `0002_messaging_delivery`).
- **`message_translations`**: `(id, message_id (CASCADE), target_language, translated_text, source_language, provider_name, created_at)` with `UNIQUE(message_id, target_language)`. Never overwrites `messages.original_text`.
- **`message_attachments`**: `(id, message_id (CASCADE), attachment_type, storage_key, file_name, mime_type, file_size_bytes, duration_ms, width, height, created_at)`.
- **`message_reactions`**: `(id, message_id (CASCADE), user_id (CASCADE), emoji, created_at)` with `UNIQUE(message_id, user_id, emoji)`.

---

### 2.10 `calls`, `call_participants`, `call_events`
- **`calls`**: `(id, conversation_id (SET NULL), initiator_id (SET NULL), call_type ('voice'|'video'), status ('ringing'|'active'|'ended'|'missed'|'rejected'|'failed'), started_at, answered_at, ended_at, duration_seconds, ai_translation_enabled, created_at)`. Calls are never recorded by default.
- **`call_participants`**: `(id, call_id (CASCADE), user_id (CASCADE), role, joined_at, left_at, participant_status, spoken_language, target_language, translation_mode, avg_e2e_latency_ms)`.
- **`call_events`**: `(id, call_id (CASCADE), actor_user_id (SET NULL), event_type, metadata_json, created_at)` for connection quality telemetry, ICE recovery, and translation fallback logs.

---

### 2.11 `notifications`
In-app and push notification log (`id`, `user_id (CASCADE)`, `notification_type`, `title`, `body`, `payload_json`, `is_read`, `read_at`, `created_at`).
