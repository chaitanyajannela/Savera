# SAVERA — System Architecture

> **Different Languages. One Conversation.**

SAVERA is an exclusively private real-time communication platform integrating messaging, internet voice calling, video calling, and bidirectional AI live voice translation across languages.

---

## 1. Product Scope Boundary

SAVERA is strictly engineered for **private personal communication**:

- **In scope**: 1:1 messaging, private group messaging, voice messages, 1:1 voice & video calling, AI message translation, AI live voice translation + synchronized subtitles, personal contacts, friend requests, call history, privacy & notification controls.
- **Explicitly excluded**: Public communities, public channels, public groups, community feeds, discussion forums, interest-based discovery, or public social networking feeds.

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    subgraph Mobile["Android Mobile Client (React Native + Expo Dev Client)"]
        UI["Expo Router UI + NativeWind + Reanimated"]
        State["Zustand + TanStack React Query"]
        RTC["React Native WebRTC (Audio / Video)"]
        WSClient["WebSocket Client (Signalling + Chat + Subtitles)"]
    end

    subgraph Backend["FastAPI Core Platform"]
        REST["REST API v1 (Auth, Users, Contacts, Messaging, Calls)"]
        WSHub["WebSocket Gateway (Signalling, Presence, Events)"]
        Auth["JWT + Refresh Rotation + Argon2id"]
        RateLimit["Redis Rate Limiter"]
    end

    subgraph Data["Persistence & State"]
        PG["PostgreSQL 16 (Normalized Relational DB)"]
        Redis["Redis 7 (Pub/Sub, Presence, Ephemeral Call State)"]
        Storage["Object Storage (Avatars & Attachments)"]
    end

    subgraph RTCInfra["NAT Traversal"]
        Turn["coturn STUN / TURN Server"]
    end

    subgraph AIPipeline["Modular AI Translation Engine (Per-Participant Pipelines)"]
        VAD["Silero VAD"]
        STT["faster-whisper STT"]
        LangID["Language Identification"]
        MT["Multilingual MT (NLLB-200)"]
        TTS["Streaming TTS (Piper / Indonesian-verified)"]
    end

    UI --> State
    State --> REST
    UI --> WSClient
    WSClient <--> WSHub
    REST --> Auth
    REST --> RateLimit
    REST --> PG
    WSHub <--> Redis
    REST --> Storage
    RTC <--> Turn
    RTC <-->|"P2P / TURN Media + Ephemeral Audio Frames"| AIPipeline
    VAD --> STT --> LangID --> MT --> TTS
    TTS -->|"Translated Audio Track / Chunk"| RTC
    MT -->|"Live Subtitles & Transcript Events"| WSHub
```

---

## 3. Mobile Client Architecture (`mobile/`)

- **Framework**: React Native + TypeScript + Expo SDK (Custom Development Build via `expo-dev-client`, **not** Expo Go, ensuring full native support for `react-native-webrtc`, background audio routing, Bluetooth SCO/A2DP, and foreground call services).
- **Navigation**: Expo Router v4+ file-based routing:
  - `(auth)/`: Welcome, Login, Register, Verify Email, Forgot/Reset Password.
  - `(tabs)/`: 5 primary bottom destinations — **HOME**, **CHATS**, **CALLS**, **CONTACTS**, **PROFILE**.
  - `settings/`: Edit Profile, Languages, Translation Preferences, Privacy, Notifications, Appearance, Blocked Users, Storage Management.
- **Design System**:
  - Custom semantic theme tokens supporting **Light** and **Dark** modes.
  - Midnight `#11121A`, Electric Violet `#795CFF`, Lavender `#B7A5FF`, Coral `#FF786B`, Soft Pink `#FFB7C5`, Mint `#82E6C1`.
  - Typography scale using **Plus Jakarta Sans** (display/headings), **Inter** (UI body), and **Manrope** (numeric/call metadata).
  - 60 FPS animations driven via **React Native Reanimated** and **Gesture Handler**.
- **State & Networking**:
  - **TanStack React Query** for server state caching, pagination, optimistic mutations, and loading/error states.
  - **Zustand** for auth session hydration, theme mode, active call/translation state, and network connectivity status.
  - **Automatic JWT Refresh Rotation**: Transparently exchanges refresh tokens on `401` responses while preventing concurrent refresh races via single-flight promise locking.
  - **Offline Resilience**: Reactive network detection (`NetInfo` / connectivity store) surfaces non-intrusive offline banners and dedicated retry states.

---

## 4. Backend Architecture (`backend/`)

- **API Framework**: Python + FastAPI + Pydantic v2.
- **Database Layer**: Async SQLAlchemy 2.0 + `asyncpg` + PostgreSQL 16 + Alembic migrations.
- **Cache & Real-Time Bus**: Redis 7 for rate limiting, WebSocket pub/sub across worker processes, online/last-seen presence, and ephemeral call state.
- **Security**:
  - Argon2id password hashing (with automatic rehash upgrade checks).
  - Short-lived HS256 JWT access tokens (15 min default).
  - Cryptographically random opaque refresh tokens stored as SHA-256 digests with **token family rotation and reuse detection** (reusing a previously rotated token revokes the entire token family).
  - Single-use expiring verification and password-reset tokens stored hashed.
  - Strict access authorization checks on every conversation, call, attachment, and profile mutation.
- **Interchangeable AI Provider Layer (`backend/app/ai/interfaces.py`)**:
  - Abstract interfaces (`VADProvider`, `STTProvider`, `LanguageIDProvider`, `TranslationProvider`, `TTSProvider`) decouple calling and messaging from specific ML runtimes.
  - Swapping `faster-whisper` for another STT engine or `NLLB-200` for another MT model requires only registering a new provider implementation without altering WebRTC signalling or UI protocols.

---

## 5. Real-Time Voice & Video Translation Architecture (Phase 5 Design)

### 5.1 Independent Directional Pipelines (Zero Feedback Loops)

During a call between Participant A (English) and Participant B (Indonesian), SAVERA establishes **two strictly isolated unidirectional AI pipelines**:

1. **Pipeline A → B**:
   - Captures *only* A's raw microphone uplink (isolated from A's local speaker playback via hardware AEC + server-side stream routing).
   - Runs Silero VAD → incremental `faster-whisper` STT → language confirmation (`en`) → sentence-boundary segmenter → `NLLB` (`eng_Latn` → `ind_Latn`) → Indonesian TTS (`Piper` / verified `id_ID` voice).
   - Outputs translated Indonesian audio + synchronized subtitle events **only** to Participant B.
2. **Pipeline B → A**:
   - Captures *only* B's raw microphone uplink.
   - Runs Silero VAD → incremental `faster-whisper` STT → language confirmation (`id`) → sentence-boundary segmenter → `NLLB` (`ind_Latn` → `eng_Latn`) → English TTS.
   - Outputs translated English audio + synchronized subtitle events **only** to Participant A.

### 5.2 Selectable Modes (Independent per Participant)

| Mode | Identifier | Audio Delivered to Listener | Subtitles Displayed | Replay Support |
|---|---|---|---|---|
| **Mode A (1)** | `voice_translation` | Translated TTS speech | Optional status pill | N/A (Auto playback) |
| **Mode B (2)** | `voice_and_subtitles` | Translated TTS speech | Synchronized original + translated | Automatic + replay |
| **Mode C (3)** | `original_and_subtitles` | Original speaker's voice | Live translated + original toggle | Manual TTS replay |

### 5.3 Reliability, Latency & Privacy Safeguards

- **Latency Telemetry**: Every processed utterance captures `vad_ms`, `stt_ms`, `lang_id_ms`, `mt_ms`, `tts_ms`, and `total_e2e_ms`.
- **Anti-Overlap & Interruption Handling**: Synthesized TTS audio frames enter a per-listener sequenced playback queue; if the remote speaker pauses/interrupts or the listener disables translation, stale queued TTS segments can be ducked or flushed without stalling the WebRTC media path.
- **Duplicate Suppression**: Incremental hypothesis stabilization compares sliding-window overlapping tokens before committing finalized translated clauses.
- **Failure Isolation**: If STT, MT, or TTS times out or errors, the pipeline emits a non-blocking degradation event and routes original audio so the conversation never drops.
- **Privacy by Default**: Calls are **never recorded by default**. Ephemeral PCM chunks live only in memory during utterance segmentation and are discarded immediately after processing. Users see a persistent visual indicator (`AI LIVE TRANSLATION`) whenever AI audio processing is active and may disable translation at any instant.

---

## 6. Supported Languages Policy

Languages are governed by a capability registry requiring verified pass status across **all three** stages (`stt_verified`, `mt_verified`, `tts_verified`) before being marked `is_live=true` in client selectors:

- **Initial Release (Target Live)**: `en` (English), `id` (Indonesian).
- **Provisioned Architecture (Gated until tested)**: `hi` (Hindi), `te` (Telugu), `es` (Spanish), `fr` (French), `de` (German), `ja` (Japanese), `ko` (Korean), `pt` (Portuguese).

---

## 7. Production Infrastructure Cost & Capacity Considerations

Free hosting tiers **do not** support production real-time audio/video translation at scale. Key cost drivers must be provisioned before production launch:

1. **TURN Relay Bandwidth (`coturn`)**: Symmetric NATs / mobile carrier CGNAT force ~15–30% of WebRTC calls through TURN relays. Video streams (0.8–2.5 Mbps/user) generate substantial egress bandwidth charges; deploy regional TURN nodes close to users and meter usage per session.
2. **AI GPU Inference**: Running `faster-whisper` + `NLLB-200` + `Piper` with conversational latency (<1.2–1.8s end-to-end) requires dedicated GPU instances (e.g., NVIDIA L4/T4/A10G) sized by concurrent active translated calls rather than generic serverless CPU tiers.
3. **PostgreSQL & Redis**: Managed PostgreSQL with automated backups and low-latency Redis for signalling pub/sub and presence.
4. **Media Object Storage**: S3-compatible storage + CDN for avatars, voice notes, and chat attachments with lifecycle cleanup policies.
