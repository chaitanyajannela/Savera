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
  "phase": "phase_7_complete"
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

## Real-Time WebSocket Channels

### `WS /ws/chat?token=<access_token>`
- Unauthenticated or invalid JWT closes with code `4001`.
- **Client → Server**: `{ "type": "ping" }`, `{ "type": "typing.start" | "typing.stop", "conversation_id": "<uuid>" }`, `{ "type": "call.sdp" | "call.ice" | "call.media_state" | "call.quality" | "call.ringing", "call_id": "<uuid>", ... }`.
- **Server → Client**: `pong`, `message.created`, `message.updated`, `message.deleted`, `message.reaction`, `message.delivered`, `message.read`, `message.translated`, `typing.start`, `typing.stop`, `presence.updated`, `friend_request.received`, `friend_request.responded`, `call.invite`, `call.accepted`, `call.ended`, `call.settings_updated`, `call.sdp`, `call.ice`, `call.media_state`, `call.quality`, `call.ringing`, `call.subtitle`, `call.subtitle_echo`, `call.translated_audio`, `call.translation_fallback`.

### `WS /ws/call-audio/{call_id}?token=<access_token>`
- Requires participant membership in `call_id` (closes `4001` on invalid token, `4003` if non-participant).
- Accepts binary 16kHz PCM audio frames or JSON messages `{ "type": "ping" | "audio.interrupt" | "audio.commit" | "audio.pcm_frame" | "audio.pcm_utterance", "pcm_base64"?: "...", "sample_rate_hz"?: 16000 }`.
- Ephemeral audio is processed directionally (`speaker -> listener`) in RAM through **Silero VAD → faster-whisper STT → Lingua LangID → NLLB-200 MT → Piper ONNX TTS** without disk recording by default, returning `pong` or `audio.processed`.

---

## Private Contacts, Requests Safety & Notifications (Phase 6)

### `GET /contacts` *(Auth Required)*
Returns `friends`, `incoming_requests`, `outgoing_requests`, and `blocked_users`.

### `POST /contacts/requests` *(Auth Required, Rate limit `20/60s`)*
- **Body**: `{ "receiver_user_id": "<uuid>", "note"?: "..." }`.
- **201 Created**: Sends a private friend request and triggers real-time `friend_request.received` + in-app notification.

### `POST /contacts/requests/{request_id}/{action}` *(Auth Required)*
- `action`: `accept`, `reject`, or `cancel`.
- Accepting creates bidirectional private `friendships` rows and emits `friend_request.responded`.

### `DELETE /contacts/{friend_user_id}` *(Auth Required)*
Removes a user from private friends.

### `POST /contacts/block` & `DELETE /contacts/block/{target_user_id}` *(Auth Required)*
- `POST` body: `{ "user_id": "<uuid>", "reason"?: "..." }`. Prevents messaging, calling, and friend invitations between blocked users.

### `POST /contacts/reports` *(Auth Required)*
- **Body**: `{ "reported_user_id": "<uuid>", "category": "spam"|"harassment"|"impersonation"|"other", "details"?: "..." }`. Records a moderation report (`201 Created`).

### `GET /notifications` & `POST /notifications/read` *(Auth Required)*
- `GET` returns paginated (`limit`, `offset`) `NotificationOut` records.
- `POST /notifications/read` body `{ "notification_id"?: "<uuid>|null" }` marks one or all unread notifications as read.

---

## Voice & Video Calling + AI Live Voice Translation (Phases 3–5)

### `GET /calls/ice-servers` *(Auth Required)*
Returns configured STUN servers plus time-limited HMAC coturn TURN credentials when `TURN_URL` and `TURN_PASSWORD` are configured.

### `GET /calls` *(Auth Required)*
Paginated (`limit`, `offset`) call history (`CallOut` including per-participant `translation_mode` and `avg_e2e_latency_ms`).

### `POST /calls` *(Auth Required, Rate limit `20/60s`)*
- **Body**: `{ "callee_user_id": "<uuid>", "call_type": "voice"|"video", "conversation_id"?: "<uuid>", "ai_translation_enabled"?: true, "translation_mode"?: "voice_translation"|"voice_and_subtitles"|"original_and_subtitles" }`.
- **201 Created**: Creates call session, starts isolated directional AI translation pipelines (`A -> B` and `B -> A`), and sends `call.invite` over `/ws/chat`.

### `GET /calls/{call_id}`, `POST /calls/{call_id}/accept`, `POST /calls/{call_id}/end` *(Auth Required)*
- Fetch call detail, accept incoming call (`active`), or end/reject/miss a call (`POST /calls/{id}/end` with `{ "status": "ended"|"rejected"|"missed" }`), immediately flushing ephemeral RAM translation buffers and persisting average E2E latency stats.

### `PATCH /calls/{call_id}/my-settings` *(Auth Required)*
- **Body**: `{ "ai_translation_enabled"?: bool, "translation_mode"?: "voice_translation"|"voice_and_subtitles"|"original_and_subtitles", "spoken_language"?: "en"|"id", "target_language"?: "en"|"id" }`.
- Independently updates ONLY this participant's incoming listening mode / outgoing spoken language without changing the remote peer's mode.

### `POST /calls/{call_id}/events` *(Auth Required)*
- **Body**: `{ "event_type": "...", "metadata_json"?: { ... } }`. Logs connection quality or lifecycle telemetry.

### `POST /calls/{call_id}/replay` *(Auth Required)*
- **Body**: `{ "text": "...", "language_code": "en"|"id" }`.
- Synthesizes clean on-demand Piper TTS WAV audio (`audio_base64`, `sample_rate_hz`, `processing_ms`) for Mode C manual subtitle replay.
