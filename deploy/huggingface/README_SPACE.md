---
title: SAVERA
emoji: 🌍
colorFrom: indigo
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# SAVERA — Different Languages. One Conversation.

24/7 free cloud deployment configured for **Hugging Face Spaces (CPU Basic 16 GB RAM, Free Tier)** + **Neon Serverless PostgreSQL (Free Tier)** + **Free STUN/TURN WebRTC NAT Traversal**.

## Required Hugging Face Space Secrets (`Settings -> Variables and secrets`)

1. `DATABASE_URL`: Your free Neon connection string (e.g. `postgresql://neondb_owner:...@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require`)
2. `JWT_SECRET_KEY`: Random 64-char secret (`python -c "import secrets; print(secrets.token_urlsafe(64))"`)
3. `DATA_ENCRYPTION_KEY`: Random 64-char AES-256-GCM encryption master key (`python -c "import secrets; print(secrets.token_urlsafe(64))"`)

## Recommended Space Variables (`Settings -> Variables and secrets -> Variables`)

- `APP_ENV=production`
- `APP_DEBUG=false`
- `RATE_LIMIT_ENABLED=true`
- `SECURITY_HEADERS_ENABLED=true`
- `STUN_URL=stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478`
- Optional free TURN credentials from Metered (`https://www.metered.ca/tools/openrelay/`) or self-hosted coturn:
  - `TURN_URL=turn:openrelay.metered.ca:80,turn:openrelay.metered.ca:443`
  - `TURN_USERNAME=<free_openrelay_username>`
  - `TURN_PASSWORD=<free_openrelay_credential>`
- Optional preview demo users in live cloud demo (`false` by default in production):
  - `ENABLE_DEMO_PROFILES=false`
