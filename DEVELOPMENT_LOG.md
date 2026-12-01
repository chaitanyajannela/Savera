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


