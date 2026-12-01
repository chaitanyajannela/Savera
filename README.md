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
│   │   ├── api/v1/          # Health, Auth, Users, Languages, Home, Messaging, WebSockets
│   │   ├── core/            # Config, DB, Redis, Argon2id/JWT security, rate limiter, email, uploads
│   │   ├── models/          # SQLAlchemy ORM models for all tables
│   │   ├── realtime/        # Authenticated WebSocket ConnectionManager
│   │   ├── schemas/         # Pydantic v2 validation & serialization
│   │   └── services/        # Business logic, messaging, AI translation & language registry
│   └── tests/               # Pytest + Alembic migration + real NLLB/Lingua tests
└── mobile/                  # React Native + Expo Custom Dev Build + TypeScript
    ├── app/                 # Expo Router ((auth), 5-tab (tabs), chat/, settings/)
    ├── src/
    │   ├── components/      # Design system UI + chat bubbles + voice player + tab bar
    │   ├── constants/       # Config, countries, language capability mirror
    │   ├── hooks/           # TanStack React Query & real-time messaging sync hooks
    │   ├── services/        # REST clients + auto-reconnecting chat WebSocket client
    │   ├── store/           # Zustand auth, theme, network & realtime stores
    │   ├── theme/           # Light & Midnight Dark semantic tokens
    │   └── types/           # TypeScript API contracts
    └── __tests__/           # Jest unit & component tests
```

---

## Quick Start (Phase 1)

### 1. Environment Configuration
```bash
cp .env.example .env
```

### 2. Infrastructure (PostgreSQL & Redis)
```bash
docker compose up -d postgres redis
```

### 3. Backend Setup & Tests
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements-dev.txt
alembic upgrade head
pytest
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 4. Mobile App Setup & Tests
> Note: SAVERA uses `expo-dev-client` + `react-native-webrtc` for native WebRTC calling; do not rely on Expo Go for calling builds.

```bash
cd mobile
npm install
npm run typecheck
npm test
npx expo run:android
```
