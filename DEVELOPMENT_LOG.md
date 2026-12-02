# SAVERA — Development Log

## Phase 1 — Application Foundation

### Environment Inspection
- Inspected `D:\translator` (initially empty workspace).
- Verified host toolchain: `git 2.56.1`, `node v25.6.0`, `npm 11.8.0`, `python 3.14.3` (`sqlite 3.50.4`, `venv`, `pip 25.3`).
- Identified missing host runtimes requiring installation/setup before full end-to-end Android emulator and Docker PostgreSQL/Redis execution: `docker`/`psql`/`redis-server`, Java JDK, Android SDK, `adb`, and Android Virtual Device (`emulator`).

### Modules Completed in Phase 1
1. **Repository & Infrastructure Setup**: `.gitignore`, `.env.example`, `docker-compose.yml` (PostgreSQL 16, Redis 7, coturn), `infra/postgres/init.sql`, `infra/coturn/turnserver.conf`.
2. **Architecture & Schema Design**: Documented system architecture (`ARCHITECTURE.md`), normalized 16+ table schema (`DATABASE_SCHEMA.md`), and API contracts (`API_DOCUMENTATION.md`).
3. **Backend Foundation (`backend/`)**:
   - FastAPI app with CORS, lifespan management, static avatar uploads, and `/api/v1/health`.
   - Argon2id password hashing, HS256 JWT access tokens, rotating opaque refresh tokens with family reuse detection, expiring single-use verification & password reset tokens, and sliding-window rate limiting.
   - Complete SQLAlchemy 2.0 ORM models (`users`, `user_preferences`, `user_devices`, `refresh_tokens`, `auth_tokens`, `friendships`, `friend_requests`, `blocked_users`, `user_reports`, `conversations`, `conversation_members`, `messages`, `message_translations`, `message_attachments`, `message_reactions`, `calls`, `call_participants`, `call_events`, `notifications`) and Alembic `0001_initial_schema` migration.
   - Interchangeable AI provider contracts (`VADProvider`, `STTProvider`, `LanguageIDProvider`, `TranslationProvider`, `TTSProvider`, `LatencyMetrics`) in `app/ai/interfaces.py`.
   - Language capability registry keeping planned languages gated until Phase 5 STT + MT + TTS tests pass.
4. **Mobile Application (`mobile/`)**:
   - Expo SDK 52 + TypeScript + Expo Router + NativeWind + Zustand + TanStack Query + Reanimated + `react-native-webrtc` dev-client configuration (plus `react-native-web`, `expo-linking`, `expo-asset`, `query-string` for interactive web preview).
   - Light and Midnight Dark design system (`#11121A`, `#795CFF`, `#B7A5FF`, `#FF786B`, `#FFB7C5`, `#82E6C1`, `#F8F8FC`, `#FFFFFF`, `#20202B`, `#858595`) with Plus Jakarta Sans, Inter, and Manrope typography.
   - Five primary bottom navigation tabs (`HOME`, `CHATS`, `CALLS`, `CONTACTS`, `PROFILE`), full Auth flow (`welcome`, `login`, `register`, `verify-email`, `forgot-password`), Home screen with `"Your world has no language barriers."` card, and complete Settings stack (`edit-profile`, `languages`, `translation`, `privacy`, `notifications`, `appearance`, `blocked-users`, `storage`).

### Phase 1 Verification Results
- **Backend Lint (`ruff check app tests`)**: `All checks passed!`
- **Backend Automated Tests (`pytest -v`)**: `8 passed` (Alembic upgrade/downgrade across all 19 tables, health & language gating, registration/verification/login/refresh-token rotation & reuse detection/password recovery/Google OAuth config check, profile/preferences/avatar magic-byte upload/home endpoints/account deletion).
- **Mobile TypeScript (`tsc --noEmit`)**: Passed with 0 errors.
- **Mobile Automated Tests (`jest --watchAll=false`)**: `4 passed` (brand tokens, language gating, `TranslationIndicator`, single-flight JWT refresh rotation).
- **Expo Web Bundle (`expo export --platform web` & `expo start --web`)**: Bundled cleanly (`2772 modules`) and served live at `http://localhost:8081` against FastAPI backend at `http://127.0.0.1:8000`.
- **Android Emulator Pending Host Prerequisites**: Native Android emulator execution (`npx expo run:android`) could not run yet because this host currently has no Android SDK, `android` CLI, `adb`, `emulator`, JDK, or Docker/PostgreSQL/Redis installed.

---

## Phase 2 — Real-Time Messaging & AI Message Translation

### Modules Completed in Phase 2
1. **Database & Storage Updates (`backend/`)**:
   - Added `messages.delivered_at` and index `ix_messages_sender_client_id` via Alembic migration `0002_messaging_delivery`.
   - Implemented `save_chat_attachment` supporting `image`, `video`, `voice`, and `file` uploads up to 25 MB while blocking executable extensions.
2. **Real Offline AI Providers (`backend/app/ai/`)**:
   - `LinguaLanguageIDProvider` (`lingua-language-detector`) for offline language identification across SAVERA's 10 language ISO codes.
   - `NLLBTranslationProvider` (`facebook/nllb-200-distilled-600M` via `transformers` & CPU `torch`, cached under `backend/.model_cache` on `D:\`).
   - Preserved immutable `messages.original_text` in PostgreSQL/SQLite alongside `message_translations`; promoted `mt_verified=True` for `en` and `id` in `language_registry.py` after real neural inference verification while keeping `stt_verified`, `tts_verified`, and `is_live_translation_ready` as `False` until Phase 5.
3. **Real-Time Messaging & WebSocket Sync (`backend/app/realtime/`, `services/`, `api/v1/`)**:
   - Private user search (`GET /api/v1/users/search`), 1:1 deduplication (`POST /conversations/direct`), exclusively private invited group creation (`POST /conversations/group`), pin/mute toggles, paginated messages (`before_id`), full-text search across original & translated text, reply, edit, soft-delete, forward, emoji reactions, read receipts, and on-demand translation (`POST /conversations/{id}/messages/{msg_id}/translate`) with non-blocking graceful fallback on failure.
   - Authenticated `WS /ws/chat?token=...` channel with multi-device `ConnectionManager` broadcasting `message.created`, `message.updated`, `message.deleted`, `message.reaction`, `message.delivered`, `message.read`, `message.translated`, `typing.start`/`typing.stop`, and `presence.updated`.
4. **Mobile Messaging & Translation UI (`mobile/`)**:
   - Added `messagingApi.ts`, `wsClient.ts` (exponential backoff reconnect & heartbeat), `chatRealtimeStore.ts`, and `useMessagingQueries.ts` (`syncWsEventToCache`, `getViewerTargetLanguage`, React Query mutations).
   - Built `app/(tabs)/chats.tsx` (live sync pill, search, filters, pin/mute actions, unread counts, translated previews), `app/chat/new.tsx` (private 1:1 & invited group creator), and `app/chat/[id].tsx` (`MessageBubble.tsx`, `VoiceAttachmentPlayer.tsx`, `ChatModals.tsx` — original + translated separation, toggle original/translation, copy translation via `expo-clipboard`, listen aloud via `expo-speech`, emoji picker, reactions, reply, edit, delete, forward modal, search-in-chat, image/video/document uploads, `expo-av` voice note recording/playback, typing indicator, Sent/Delivered/Read receipts).

5. **Demo Profiles & Feature Guide (`backend/app/services/demo_seed.py`, `mobile/src/components/auth/DemoProfilesCard.tsx`)**:
   - Added idempotent development seeding for `@alice_demo` (English -> Indonesian) and `@budi_demo` (Indonesian -> English) with confirmed friendship, verified email flags, welcome notifications, and real NLLB-200 EN↔ID translated starter messages.
   - Added 1-tap Instant Demo Profile cards to `/welcome` and `/login` (using real `POST /api/v1/auth/login` + Argon2id/JWT auth, gated strictly to `APP_ENV=development` via `GET /api/v1/auth/demo-profiles`) alongside a structured "How SAVERA Works" feature guide on `/welcome`.

### Phase 2 Verification Results
- **Backend Lint (`ruff check app tests`)**: `All checks passed!`
- **Backend Automated Tests (`pytest -v`)**: `14 passed in 36.98s` (including real `LinguaLanguageIDProvider`, real offline `facebook/nllb-200-distilled-600M` EN↔ID translation test, full messaging/attachment/translation-failure lifecycle, Alembic `0002_messaging_delivery`, WebSocket auth + typing test, and demo profile seeding + non-dev guard test).
- **Mobile TypeScript (`npm run typecheck` / `tsc --noEmit`)**: Passed with 0 errors.
- **Mobile Automated Tests (`npm test -- --watchAll=false`)**: `2 suites, 9 passed in 46.2 s` (`foundation.test.tsx` including `DemoProfilesCard`, `messaging.test.tsx`).
- **Unified Web Bundle & Live E2E (`expo export --platform web --output-dir ..\backend\web_dist --clear`)**: Bundled cleanly (`2741 modules`) and served from FastAPI at `http://127.0.0.1:8000` (local preview DB migrated to `0002_messaging_delivery`). Live Chromium verification confirmed `/welcome` Instant Demo Profiles, How SAVERA Works feature cards, 1-tap `alice_demo` login to `/home`, and live EN↔ID NLLB-200 chat translation with `budi_demo` with zero console errors.

---

## Phases 3–7 — WebRTC Calling, Directional AI Live Voice Translation, Private Contacts & Final Verification

### Modules Completed in Phases 3–7
1. **Offline Neural Speech Pipeline & AI Provider Registry (`backend/app/ai/`, `requirements.txt`, `pyproject.toml`)**:
   - Installed `silero-vad`, `faster-whisper`, `piper-tts`, `onnxruntime`, `scipy`, and `soundfile` into `backend/.venv`.
   - Implemented `SileroVADProvider` (`vad_silero.py`, ONNX 16 kHz streaming VAD + `VADUtteranceBuffer`), `FasterWhisperSTTProvider` (`stt_whisper.py`, in-memory float32 16 kHz resampling + transcription), and `PiperTTSProvider` (`tts_piper.py`, auto-cached `en_US-lessac-medium` & `id_ID-news_tts-medium` ONNX voices under `backend/.model_cache/piper`).
   - Added `register_all_ai_providers()` in `registry.py` and lifespan warmup in `main.py`.
   - Promoted English (`en`) and Indonesian (`id`) to `stt_verified=True`, `mt_verified=True`, `tts_verified=True`, and `is_live_translation_ready=True` in `language_registry.py` and `mobile/src/constants/languages.ts`, while keeping `hi`, `te`, `es`, `fr`, `de`, `ja`, `ko`, and `pt` locked (`False`) behind automated verification.
2. **Directional Real-Time Voice Pipeline (`backend/app/services/voice_pipeline.py`)**:
   - Implemented `CallTranslationCoordinator` with strictly isolated speaker -> listener directional pipelines (`A -> B` and `B -> A`) to prevent echo/translation feedback loops.
   - Supports independent per-listener modes: **Mode A** (`voice_translation`), **Mode B** (`voice_and_subtitles`), and **Mode C** (`original_and_subtitles` with `POST /calls/{id}/replay` on-demand TTS synthesis), plus per-listener `ai_translation_enabled` and language overrides (`PATCH /calls/{id}/my-settings`).
   - Includes `epoch` interruption handling, 4-second duplicate-utterance suppression, graceful non-blocking fallback (`call.translation_fallback`), per-utterance `LatencyMetrics` (`vad_ms`, `stt_ms`, `lang_id_ms`, `mt_ms`, `tts_ms`, `total_e2e_ms`), ephemeral RAM-only audio buffers (never recorded to disk by default), and `WS /ws/call-audio/{call_id}`.
3. **1:1 WebRTC Voice & Video Calling & Signaling (`backend/app/services/calling_service.py`, `api/v1/calls.py`, `ws.py`)**:
   - Added `GET /calls/ice-servers` (STUN + HMAC time-limited coturn TURN credential builder), call initiation/accept/end/miss lifecycle, telemetry recording (`POST /calls/{id}/events`), block enforcement (`403` when blocked), and `/ws/chat` relay for `call.sdp`, `call.ice`, `call.media_state`, `call.quality`, and `call.ringing`.
4. **Private Contacts, Invitations, Safety & Notifications (`backend/app/services/contacts_service.py`, `api/v1/contacts.py`, `notifications.py`)**:
   - Added `GET /contacts`, friend request `send` / `accept` / `reject` / `cancel` with real-time `friend_request.*` WebSocket events, `remove contact`, `block`/`unblock`, user safety `report`, and `GET /notifications` + `POST /notifications/read`.
5. **Cross-Platform Calling, Hardware Cleanup & Social UI (`mobile/`)**:
   - Built Web & Native WebRTC adapters (`rtcAdapter.ts`, `rtcAdapter.native.ts`), `VideoStreamView.tsx` / `.native.tsx`, `IncomingCallOverlay.tsx`, `useCallStore`, `saveraCallController` (FIFO non-overlapping translated WAV playback queue, raw remote audio auto-muting in Mode A/B, zero-gain Web Audio mic capture -> PCM WS, RTT quality polling, and `sessionEpoch` race guard + sender/receiver `track.stop()` hardware teardown so camera & mic switch off immediately on hangup/remote `call.ended`/startup abort).
   - Upgraded `app/(tabs)/contacts.tsx`, `app/(tabs)/calls.tsx`, `app/(tabs)/home.tsx`, `app/chat/[id].tsx`, `app/_layout.tsx`, and added `app/call/[id].tsx` with UTC-normalized elapsed timer, `NOT RECORDED` privacy chip, distinct `AI TRANSLATION ACTIVE` waveform card, independent 2-line Mode A/B/C selector, synchronized live subtitles + `SHOW ORIG`/`HIDE ORIG` + `REPLAY`, and bottom control dock.

### Final Verification Results (Phases 3–7)
- **Backend Lint (`ruff check app tests`)**: `All checks passed!`
- **Backend Automated Tests (`pytest -v`, unfiltered)**: `20 passed in 89.60s` across all 20 tests — including `test_contacts_friend_requests_block_report_and_notifications`, `test_voice_and_video_call_lifecycle_and_independent_modes`, `test_websocket_webrtc_signaling_sdp_and_ice_relay`, `test_pipeline_modes_interruption_dedupe_and_failure_fallback`, `test_call_audio_websocket_and_replay_endpoint`, real offline `test_real_nllb_english_indonesian_translation`, and concurrent bidirectional real-audio `test_real_bidirectional_en_id_speech_vad_stt_mt_tts_pipeline` (Silero VAD + faster-whisper + Lingua + NLLB-200 + Piper ONNX EN/ID TTS).
- **Mobile TypeScript (`npm run typecheck` / `tsc --noEmit`)**: Passed with 0 errors.
- **Mobile Automated Tests (`npm test -- --watchAll=false`)**: `3 suites, 15 passed in 50.785s` (`foundation.test.tsx`, `messaging.test.tsx`, and `calling_and_contacts.test.tsx`, including tests proving immediate camera/mic track shutdown on local End Call, remote `call.ended` WebSocket termination, and startup acquisition cancellation race).
- **Unified Web Bundle & Live Browser Verification (`expo export --platform web --output-dir ..\backend\web_dist --clear` -> `2752 modules`)**: Served unified at `http://127.0.0.1:8000` (and `http://localhost:8000`). Live headless Chromium runs verified `/welcome` demo sign-in (`alice_demo`), `/contacts` (`Budi Santoso` friend, person lookup, notifications modal), `/chats` header Voice/Video call actions, `/calls` Quick Call Contacts & history, active Video Call `/call/[id]` timer (`00:01` -> `00:10`), crisp 2-line Mode A/B/C switching, camera `<video>` toggle (`1 -> 0 -> 1`), and clean teardown on End Call (`0` `<video>` elements left mounted, `Video • ended` recorded in call history, 0 uncaught console/page errors).

### Host Environment Gaps Still Requiring User/Target Setup for Native APK Deployment
- **Docker / Managed PostgreSQL 16 + Redis 7 + coturn**: Docker/PostgreSQL/Redis binaries are not installed locally on this Windows host; local live preview used `sqlite+aiosqlite` (`savera_preview.db`) with in-memory fallback rate limiting. Run `docker compose up -d postgres redis coturn` for multi-device staging/production TURN relay and PostgreSQL/Redis persistence.
- **Android SDK / Emulator / Physical Devices**: Android SDK, `adb`, JDK, and AVDs are not present on this host, so physical Android-to-Android WebRTC hardware call validation (`npx expo run:android`) remains to be executed on an Android SDK machine or physical Android devices.

---

## Security & Transparent Encryption Hardening (Invisible to Frontend)

- **Envelope Encryption Core (`backend/app/core/encryption.py`)**:
  - Uses NIST-standard **HKDF-SHA256** domain-separated key derivation (`DATA_ENCRYPTION_KEY` / fallback dev key) + **AES-256-GCM** with unique per-write 96-bit CSPRNG nonces and associated-data authentication tags.
  - `EncryptedText` SQLAlchemy `TypeDecorator` transparently encrypts `messages.original_text` and `message_translations.translated_text` at rest while remaining compatible with legacy unprefixed rows; `messaging_service.search_messages` transparently searches decrypted contents.
  - `storage.py` + `main.py` encrypt all uploaded chat attachments on disk (`SAVERAENC1` header + AES-256-GCM) and serve `/uploads/{file_path:path}` with path-traversal rejection, `.svg`/`.html`/`.js` serving block, HTTP `Range` byte serving, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
  - `EphemeralCallKeyVault` generates 256-bit transient keys in RAM per active call to seal utterance audio handoffs and overwrites key buffers to zero bytes upon call end.
- **Transport, Headers & Secrets Validation (`backend/app/main.py`, `ws.py`, `config.py`)**:
  - Added HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: geolocation=(), payment=(), usb=()`, and `Cache-Control: private, no-store` on `/api/` & `/uploads/`).
  - Enforced WebSocket payload size caps (`64 KB` on `/ws/chat`, `512 KB` on `/ws/call-audio`, closing oversized frames with code `1009`), SDP/ICE signaling validation, and fail-closed production secret enforcement (`validate_production_secrets()`).
  - Kept the frontend UI completely unchanged with no visible security banners, modals, or extra chrome.
- **Verification (`ruff check app tests` & `pytest -v`)**:
  - `ruff check app tests`: `All checks passed!`
  - Unfiltered `pytest -v`: **`24 passed in 75.11s`** (`test_encryption_and_security.py` verified unique CSPRNG nonces, GCM tag tamper rejection, raw SQLite ciphertext verification, decrypted in-chat search, raw disk attachment ciphertext check + transparent HTTP decryption, HTTP security headers, path traversal rejection, and WebSocket `1009` oversize cutoff).

---

## Interactive Spoken & Target Translation Language Prompts

- **`LanguageSetupModal` (`mobile/src/components/ui/LanguageSetupModal.tsx`)**:
  - Added a unified interactive modal asking two explicit questions: **"1. What language do you speak?"** and **"2. Translate incoming messages & speech to:"**, displaying active selectable options (English & Indonesian) plus upcoming locked roadmap languages.
- **Integrated Across Key Entrypoints**:
  - **Home (`app/(tabs)/home.tsx`)**: Added tappable `"Your Translation Languages"` bar (`Speak: ... • Translate to: ... • CHANGE`) and header language-pair tap trigger updating user profile (`PATCH /api/v1/users/me`).
  - **Pre-Call Confirmation (`app/(tabs)/calls.tsx`, `app/(tabs)/contacts.tsx`, `app/chat/[id].tsx`)**: Placing a Voice or Video call opens the pre-call language prompt pre-filled from profile settings and sends explicit `spoken_language` & `target_language` to `POST /api/v1/calls`.
  - **Live Active Call (`app/call/[id].tsx`, `callStore.ts`, `callController.ts`)**: Made the active call language-pair pill tappable (`CHANGE`) so users can switch their live spoken and incoming target translation languages mid-call (`PATCH /api/v1/calls/{call_id}/my-settings`).
  - **In-Chat (`app/chat/[id].tsx`)**: Added chat header language button & tappable subtitle to adjust spoken & incoming message translation languages directly inside any conversation.
- **Verification**:
  - `npm run typecheck`: Passed with 0 errors.
  - `npm test -- --watchAll=false`: `3 suites, 16 passed in 26.825s` (including new interactive `LanguageSetupModal` selection test in `calling_and_contacts.test.tsx`).
  - Unified Web Export (`expo export --platform web` -> `2753 modules`) + Chromium live verification confirmed Home, Pre-Call, Mid-Call, and Chat interactive language prompts and `PATCH /api/v1/users/me` / `PATCH /api/v1/calls/.../my-settings` `200 OK` persistence with zero console errors.

---

## Free Live Stack (PostgreSQL 16 + Redis 8 + Cloudflare Tunnel) & Free 24/7 Cloud Kit (Hugging Face Spaces + Neon)

### Local Free Stack Installed & Running
- **PostgreSQL 16.16 (Portable User-Space Install)**: Installed official EDB x64 PostgreSQL 16.16 binaries under `.local_runtime/pgsql/`, initialized UTF-8 cluster `.local_runtime/pgdata/`, created role `savera` and database `savera` on `127.0.0.1:5432`, and executed `alembic upgrade head` (`0001_initial_schema` -> `0002_messaging_delivery`).
- **Redis 8.10.3**: Installed via WinGet (`taizod1024.redis-windows-fork`) and running on `127.0.0.1:6379` for rate limiting and coordination readiness.
- **Public HTTPS Exposure (`cloudflared` 2026.11.2)**: Exposed the unified FastAPI + Expo Web application (`127.0.0.1:8000`) publicly over HTTPS/WSS via `trycloudflare.com` quick tunnel.
- **Free STUN / TURN NAT Traversal**: Configured `STUN_URL=stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478` with comma-separated multi-URL STUN/TURN parsing in `backend/app/services/calling_service.py` (`build_ice_servers`).

### Free 24/7 Cloud Deployment Kit (Hugging Face Spaces + Neon PostgreSQL)
- **Database & Origin Compatibility**:
  - Updated `backend/app/core/config.py` and `backend/app/core/database.py` (`async_database_config`, `sync_database_url`) to normalize standard Neon/PostgreSQL URLs (`postgres://`, `postgresql://`, `?sslmode=require`, `channel_binding`) into `postgresql+asyncpg://` + SSL `connect_args={"ssl": "require"}` and `postgresql+psycopg://` for Alembic migrations.
  - Updated `mobile/src/constants/config.ts` (`isUnifiedWebOrigin()`) so HTTPS origins without explicit ports (`*.trycloudflare.com`, `*.hf.space`) route REST (`https://.../api/v1`) and WebSockets (`wss://.../ws/...`) cleanly to the serving host.
- **Deployment Package**: Added multi-stage `Dockerfile` (Expo Web build + CPU PyTorch FastAPI image on port `7860` under UID `1000`), `.dockerignore`, `backend/start.sh` (`alembic upgrade head && uvicorn`), `deploy/huggingface/README_SPACE.md`, and `deploy/huggingface/deploy_hf_space.ps1`.

### Verification Results
- **Backend Lint (`ruff check app tests`)**: `All checks passed!`
- **Backend Automated Tests (`pytest -v`, unfiltered)**: `25 passed in 81.87s` (including `test_neon_and_postgres_url_normalization_and_ice_servers`).
- **Mobile TypeScript (`npm run typecheck`)**: Passed with `0` errors; **Mobile Jest (`npm test -- --watchAll=false`)**: `3 suites, 16 passed in 32.77s`; **Expo Web Export**: `2753 modules` into `backend/web_dist`.
- **Live Public Tunnel + Browser E2E Verification**: Verified `GET 200 /api/v1/health` returning `{"status":"ok","service":"SAVERA","environment":"development","database":"connected","redis":"connected","phase":"phase_7_complete"}`, 1-tap `alice_demo` sign-in, interactive `"Your Languages"` save (`PATCH 200 /api/v1/users/me`), and real-time PostgreSQL-backed EN↔ID NLLB translation in Chromium with zero uncaught console errors or API `>= 400` failures.



