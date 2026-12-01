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
  "phase": "phase_1_foundation"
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
