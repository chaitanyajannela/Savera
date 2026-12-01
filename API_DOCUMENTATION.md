# SAVERA — API Documentation (v1)

Base URL (local development): `http://localhost:8000/api/v1`  
Android Emulator loopback: `http://10.0.2.2:8000/api/v1`

---

## Authentication

All protected endpoints require an `Authorization: Bearer <access_token>` header.

### `GET /health`
Verifies service, database, and Redis connectivity.
- **200 OK**:
```json
{
  "status": "ok",
  "service": "SAVERA",
  "environment": "development",
  "database": "connected",
  "redis": "connected",
  "phase": "phase_2_messaging_translation"
}
```

### `GET /languages`
Lists language capabilities, verification status (`stt_verified`, `mt_verified`, `tts_verified`, `is_live_translation_ready`), and whether Google OAuth is configured (`google_oauth_enabled`).

### `POST /auth/register`
Rate limit: `10 requests / 60s`.
- **Body**: `email`, `username`, `password`, `display_name`, `country`, `native_language`, `preferred_translation_language`, `bio` (optional), `device` (optional).
- **201 Created**: Returns `user`, `tokens` (`access_token`, `refresh_token`, `token_type`, `expires_in`), and `email_verification_required`.

### `POST /auth/login`
Rate limit: `15 requests / 60s`.
- **Body**: `identifier` (email or username), `password`, `device` (optional).
- **200 OK**: Returns `AuthResponse`.

### `POST /auth/refresh`
Rate limit: `30 requests / 60s`.
- **Body**: `refresh_token`.
- Rotates the refresh token. Reusing a previously rotated token immediately revokes the entire token family (`401 Unauthorized`).

### `POST /auth/logout` *(Auth Required)*
- **Body**: `{ "refresh_token": "..." }` (optional; revokes all user refresh tokens if omitted).

### `POST /auth/verify-email`
- **Body**: `{ "email": "...", "token": "..." }`.
- **200 OK**: Returns updated `UserOut` with `is_email_verified: true`.

### `POST /auth/resend-verification`
- **Body**: `{ "email": "..." }`.

### `POST /auth/forgot-password`
- **Body**: `{ "email": "..." }`.

### `POST /auth/reset-password`
- **Body**: `{ "email": "...", "token": "...", "new_password": "..." }`.

### `POST /auth/google`
- **Body**: `{ "id_token": "...", "country": "...", "native_language": "en", "preferred_translation_language": "id" }`.
- Returns `501 Not Implemented` if `GOOGLE_OAUTH_CLIENT_IDS` is not configured.

### `GET /auth/demo-profiles` *(Development Preview Only)*
Returns the idempotently seeded English (`alice_demo`) and Indonesian (`budi_demo`) demo accounts when `APP_ENV=development` and `ENABLE_DEMO_PROFILES=true`; returns `[]` in non-development environments. Demo sign-in authenticates normally through `POST /auth/login`.

---

## Users, Profiles & Settings

### `GET /users/me` *(Auth Required)*
Returns the authenticated user's profile and `preferences`.

### `PATCH /users/me` *(Auth Required)*
Updates `display_name`, `username`, `country`, `native_language`, `preferred_translation_language`, `bio`, or `online_status`.

### `PATCH /users/me/preferences` *(Auth Required)*
Updates `default_translation_mode`, `auto_translate_messages`, `auto_translate_calls`, `ai_audio_processing_consent`, `retain_call_transcripts`, `show_online_status`, `show_last_seen`, `read_receipts_enabled`, `push_messages_enabled`, `push_calls_enabled`, `push_friend_requests_enabled`, and `theme_mode`.

### `POST /users/me/avatar` *(Auth Required)*
Multipart file upload (`file`) validated for PNG/JPEG/WEBP magic bytes and max size (5 MB).

### `POST /users/me/devices` *(Auth Required)*
Registers or updates device metadata and push token.

### `GET /users/me/blocked` *(Auth Required)*
Paginated list (`limit`, `offset`) of blocked users.

### `DELETE /users/me` *(Auth Required)*
Requires `{ "password": "...", "confirmation_phrase": "DELETE MY SAVERA ACCOUNT" }`. Anonymizes user PII, deactivates account, and revokes all tokens/devices.

---

## Home & Phase 1 Overview Endpoints

### `GET /home/summary` *(Auth Required)*
Returns `online_friends`, `recent_conversations`, `recent_calls`, `missed_calls_count`, `unread_notifications_count`, `recent_activity`, and `total_contacts_count` directly from PostgreSQL.

### `GET /home/conversations` *(Auth Required)*
Paginated (`limit`, `offset`) list of user's private conversations.

### `GET /home/calls` *(Auth Required)*
Paginated (`limit`, `offset`) list of user's call history.

### `GET /home/contacts` *(Auth Required)*
Paginated (`limit`, `offset`) list of confirmed friends.

---

## Private Messaging & AI Message Translation (Phase 2)

### `GET /users/search?q=&limit=20` *(Auth Required)*
Private member lookup by `@username` or `display_name` (never exposes public social feeds).

### `GET /conversations` *(Auth Required)*
Paginated (`limit`, `offset`) list of private 1:1 and invited group chats, ordered pinned-first then by `last_message_at`, including unread counts and peer/member metadata.

### `POST /conversations/direct` *(Auth Required)*
- **Body**: `{ "peer_user_id": "<uuid>" }`.
- Creates or resumes the deduplicated 1:1 conversation (`direct_pair_key`).

### `POST /conversations/group` *(Auth Required)*
- **Body**: `{ "title": "...", "member_ids": ["<uuid>"] }`.
- Creates an exclusively private invited group conversation.

### `GET /conversations/{id}`, `PATCH /conversations/{id}/pin`, `PATCH /conversations/{id}/mute` *(Auth Required)*
Fetch conversation metadata or toggle `enabled` boolean for `is_pinned` / `is_muted`.

### `GET /conversations/{id}/messages?limit=40&before_id=` *(Auth Required)*
Returns chronological `MessageOut` items with separate `original_text`, `detected_language`, cached `translations[]`, `attachments[]`, `reactions[]`, `delivered_at`, and `is_read_by_peer`.

### `GET /conversations/{id}/messages/search?q=` *(Auth Required)*
Searches both original and translated message content inside the conversation.

### `POST /conversations/{id}/messages` *(Auth Required, Rate limit `60/60s`)*
- **Body**: `{ "message_type": "text", "original_text": "...", "reply_to_id"?: "<uuid>", "client_message_id"?: "..." }`.
- Identifies language with `LinguaLanguageIDProvider`, preserves immutable `original_text`, and runs real `NLLBTranslationProvider` (`facebook/nllb-200-distilled-600M`) auto-translation for recipients with `auto_translate_messages` enabled. Never blocks or fails the send if MT fails.

### `POST /conversations/{id}/attachments` *(Auth Required, Rate limit `20/60s`)*
Multipart upload (`attachment_type`: `image` | `video` | `voice` | `file`, `file`, optional `caption`, `duration_ms`, `reply_to_id`) up to 25 MB; blocks executables.

### `PATCH /conversations/{id}/messages/{msg_id}` / `DELETE /conversations/{id}/messages/{msg_id}` *(Auth Required)*
Sender-only text edit (marks `is_edited = true`) or soft-delete (`deleted_at`).

### `POST /conversations/{id}/messages/{msg_id}/forward` & `.../reactions` *(Auth Required)*
Forward messages into another private conversation where the user is a member, or toggle emoji reactions (`{ "emoji": "❤️" }`).

### `POST /conversations/{id}/messages/{msg_id}/translate` *(Auth Required, Rate limit `40/60s`)*
- **Body**: `{ "target_language": "id"|"en", "source_language"?: "..." }`.
- Returns `{ "message_id", "status": "translated"|"same_language"|"unavailable", "translation", "error_detail" }`. Never mutates `original_text`.

### `POST /conversations/{id}/read` *(Auth Required)*
- **Body**: `{ "last_read_message_id"?: "<uuid>" }`. Resets unread count and emits `message.read` if `read_receipts_enabled`.

---

## Real-Time WebSocket Channel

### `WS /ws/chat?token=<access_token>`
- Unauthenticated or invalid JWT closes with code `4001`.
- **Client → Server**: `{ "type": "ping" }`, `{ "type": "typing.start" | "typing.stop", "conversation_id": "<uuid>" }`.
- **Server → Client**: `pong`, `message.created`, `message.updated`, `message.deleted`, `message.reaction`, `message.delivered`, `message.read`, `message.translated`, `typing.start`, `typing.stop`, `presence.updated`.
