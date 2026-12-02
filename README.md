# SAVERA

### Different Languages. One Conversation.

SAVERA is a private multilingual communication application combining real-time messaging, WebRTC voice and video calling, and bidirectional AI live voice translation with synchronized translated subtitles.

---

## Core Design Principles

- **Exclusively Private Communication**: Built strictly for 1:1 chats, private invited groups, private contacts, and 1:1 voice/video calling. No public communities, channels, or social discovery feeds.
- **Bidirectional Live Translation**: Speak naturally in your native language while the remote participant hears translated audio and sees synchronized subtitles in theirs.
- **Privacy First**: Calls are never recorded by default, audio buffers are ephemeral, and users control AI translation and visibility preferences independently.
- **Honest Language Rollout**: Initial support targets **English (`en`)** and **Indonesian (`id`)**. Additional languages (`hi`, `te`, `es`, `fr`, `de`, `ja`, `ko`, `pt`) are architecturally provisioned and gated behind automated STT, MT, and TTS verification tests.

---

## Repository Structure

```text
savera/
├── ARCHITECTURE.md          # System, WebRTC, AI pipeline & cost architecture
├── DATABASE_SCHEMA.md       # Normalized PostgreSQL schema (16 core + auth tables)
├── API_DOCUMENTATION.md     # Versioned REST v1 API reference
├── DEVELOPMENT_LOG.md       # Chronological module-by-module engineering log
├── docker-compose.yml       # PostgreSQL 16, Redis 7, and coturn STUN/TURN
├── .env.example             # Environment variable template (never commit .env)
├── infra/
│   ├── postgres/init.sql
│   └── coturn/turnserver.conf
├── backend/                 # Python + FastAPI + SQLAlchemy 2.0 + Alembic + Pytest
│   ├── alembic/
│   ├── app/
│   │   ├── ai/              # Interchangeable VAD / STT / LangID (Lingua) / MT (NLLB-200) / TTS contracts
│   │   ├── api/v1/          # Health, Auth, Users, Languages, Home, Messaging, Contacts, Calls, WebSockets
│   │   ├── core/            # Config, DB, Redis, Argon2id/JWT security, rate limiter, email, uploads
│   │   ├── models/          # SQLAlchemy ORM models for all tables
│   │   ├── realtime/        # Authenticated WebSocket ConnectionManager
│   │   ├── schemas/         # Pydantic v2 validation & serialization
│   │   └── services/        # Messaging, Contacts, Calling, Directional Voice Pipeline & Language Registry
│   └── tests/               # Pytest suite + Alembic migration + real NLLB/Lingua/Whisper/Piper speech tests
└── mobile/                  # React Native + Expo Custom Dev Build + TypeScript
    ├── app/                 # Expo Router ((auth), 5-tab (tabs), chat/, call/, settings/)
    ├── src/
    │   ├── components/      # Design system UI + chat bubbles + voice player + WebRTC video & incoming call views
    │   ├── constants/       # Config, countries, language capability mirror
    │   ├── hooks/           # TanStack React Query & real-time WS cache sync hooks
    │   ├── services/        # REST clients + auto-reconnecting WS + WebRTC adapter + call controller
    │   ├── store/           # Zustand auth, theme, network, call & chat realtime stores
    │   ├── theme/           # Light & Midnight Dark semantic tokens
    │   └── types/           # TypeScript API contracts
    └── __tests__/           # Jest unit & component tests
```

---

## Quick Start

### 1. Environment Configuration
```bash
cp .env.example .env
```

### 2. Infrastructure (PostgreSQL, Redis & coturn)
```bash
docker compose up -d postgres redis coturn
```

### 3. Backend Setup & Tests
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements-dev.txt
alembic upgrade head
pytest -v
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 4. Mobile / Unified Web App Setup & Tests
> Note: Native Android builds use `expo-dev-client` + `react-native-webrtc` (`npx expo run:android`, requiring Android SDK, JDK, and emulator/device on the host). For local interactive preview in Chromium/Web, export the web bundle into `backend/web_dist` and serve it unified with FastAPI at `http://127.0.0.1:8000`.

```bash
cd mobile
npm install
npm run typecheck
npm test -- --watchAll=false
.\node_modules\.bin\expo.cmd export --platform web --output-dir ..\backend\web_dist --clear
```

### Live Translation Modes (Voice & Video Calls)
- **Mode A (`voice_translation`)**: Plays translated AI voice aloud cleanly with minimal visual chrome.
- **Mode B (`voice_and_subtitles`)**: Plays translated AI voice aloud while displaying synchronized original and translated subtitles + per-utterance E2E latency.
- **Mode C (`original_and_subtitles`)**: Preserves the caller's original voice while displaying live subtitles with on-demand audio `REPLAY`.
Each participant controls their incoming listening mode and AI toggle independently mid-call via `PATCH /api/v1/calls/{call_id}/my-settings`.
