# Aanya — Bilingual Clinical Voice Receptionist (AWS)

Aanya is an AWS-powered, voice-first bilingual (**Indian English + Hindi**) clinic receptionist for **Aanya Winter Care Clinic (Demo)** in Delhi. Designed for elderly callers during cold winter mornings—no hold music, deterministic red-flag safety interrupts (`112`), atomic DynamoDB slot locking, and a live Staff Dashboard over SSE.

> **Disclaimer:** This project uses **Demo data** (demo doctors, patients, and phone numbers). It is **not a medical device**, never diagnoses conditions or recommends medication, and never places real emergency calls—it advises callers to dial `112` and alerts clinic staff on the dashboard.

---

## Judge in 90 Seconds

1. **Guides for the Team & Architecture Deep-Dives:**
   - Phase-wise 4-member execution plan: [TEAM_PLAN.md](file:///d:/winterhack/TEAM_PLAN.md)
   - First-principles architecture guide (English): [ARCHITECTURE_GUIDE.md](file:///d:/winterhack/ARCHITECTURE_GUIDE.md)
   - First-principles architecture guide (Hinglish): [ARCHITECTURE_GUIDE_HINGLISH.md](file:///d:/winterhack/ARCHITECTURE_GUIDE_HINGLISH.md)
2. **Start Locally (`backend/` + `frontend/`):**
   ```powershell
   # Terminal 1 — Backend
   cd backend
   npm install
   npm run dev
   ```
   ```powershell
   # Terminal 2 — Frontend
   cd frontend
   pnpm install
   pnpm dev
   ```
3. **Test the 3 Core Scenarios (`http://localhost:5173`):**
   - **English Booking:** Tap **Demo 1** (or use **Tap to talk** in English) for winter fever/cough → routes to **Dr. Ambuj Garg (General Medicine)** and books an atomic slot.
   - **Hindi Booking:** Switch to **हिन्दी** or tap **Demo 2** → books in Hindi and logs a Pre-visit brief.
   - **Emergency Interrupt:** Tap **Demo 3** (or say *"chest pain"* / *"सीने में दर्द"*) → deterministic `safetyGuard` interrupts before the AI, plays pre-cached `112` emergency audio, and pushes a RED alert card to `/dashboard` until acknowledged.

---

## System Architecture

```mermaid
flowchart LR
    U["Caller Browser\n(React + pcm-worklet.js\nTap to talk + EN/HI + 3 Demos)"] -->|"16 kHz PCM WebSocket /ws/voice\nor WAV POST /api/voice"| B["Backend Server\n(Node.js + Express + ws\nApp Runner / ECS Fargate + ALB)"]
    S["Staff Dashboard /dashboard"] <-->|"SSE /api/events\n(2s Polling Fallback)"| B

    B -->|"16 kHz Audio"| T["Amazon Transcribe Streaming\n(en-IN / hi-IN)"]
    T -->|"Partial & Final Transcripts"| G{"Deterministic safetyGuard\n(9 Categories + Negation)"}

    G -->|"Red Flag Triggered"| E["Abort Agent/TTS + Pre-Cached 112 MP3\nEMERGENCY CallLog + Red SSE Alert\n+ Optional SNS Email"]
    G -->|"Clear"| R["Winter Router\n(General Medicine / Pulmonology)"]
    R --> A["Agent Adapter\n(Strands / Bedrock ConverseStream\n+ Optional Guardrail)"]
    A <-->|"Query + Projection + TransactWrite\n+ 60s TTL Cache"| D["Amazon DynamoDB\n(Doctors, Slots, Bookings, CallLogs, Advisories)"]
    A -->|"Short Plain-Text Sentences"| P["Amazon Polly\n(Kajal Neural MP3)"]
    P -->|"Audio + Measured Timings"| U

    B -->|"Structured JSON Tool Logs\n& Stage Latency Metrics"| CW["Amazon CloudWatch"]
    U -.->|"Static Hosting + Filler MP3s"| CF["Amazon S3 + CloudFront"]
```

---

## AWS Services Used & Exact Roles

| AWS Service | Exact Job in Architecture |
|---|---|
| **Amazon S3 + CloudFront** | Hosts the React + Vite frontend over HTTPS (and optional Tier 2 pre-cached filler MP3s). |
| **AWS App Runner / ECS Fargate + ALB** | Hosts the containerized Express + WebSocket + SSE backend (`ECS Fargate + ALB` used when native persistent WebSocket/SSE upgrades are required). |
| **Amazon Transcribe Streaming** | Converts live 16 kHz PCM audio (`en-IN` / `hi-IN`) into partial and final transcripts. |
| **Amazon Bedrock + Strands Agents** | Drives receptionist conversation and tool execution (`Strands` primary, `ConverseStream` fallback via `AGENT_MODE`, optional `GUARDRAIL_ID`). |
| **Amazon Polly (`Kajal` Neural)** | Synthesizes warm Indian English and Hindi plain-text sentences to MP3 audio. |
| **Amazon DynamoDB** | Stores 5 tables (`Doctors`, `Slots` with GSIs, `Bookings`, `CallLogs` with `ttl`, `Advisories`); enforces double-booking prevention via `TransactWriteCommand` + `ConditionExpression`. |
| **Amazon CloudWatch** | Captures structured JSON logs for call lifecycle, `safetyGuard` triggers, tool calls, and measured per-stage timings. |
| **Amazon SNS** *(Tier 2)* | Sends emergency alert emails to clinic staff when triggered. |
| **EventBridge Scheduler + Lambda** *(Tier 2)* | Schedules one-time pre-appointment reminders onto the Staff Dashboard + SNS. |
| **Amazon Translate** *(Tier 2)* | Provides English translation alongside original Hindi symptoms in the Pre-visit brief modal. |

---

## Environment Variables & Tests

- Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local` (never commit `.env` files or AWS keys; use IAM roles in AWS).
- Run automated tests:
  ```powershell
  cd backend
  npm test
  ```
  ```powershell
  cd frontend
  pnpm exec tsc -p tsconfig.app.json --noEmit
  pnpm build
  ```

---

## Honest Known Limitations & Reuse Note

- **Demo Scope:** Uses synthetic demo clinic data; does not verify caller identity, process payments, or dispatch real ambulances.
- **Voice Environment:** Live streaming requires browser microphone permission and active AWS credentials/region support for Transcribe Streaming, Bedrock, and Polly `Kajal`.
- **Reuse Note:** `bolna/` (excluded via `.gitignore`) was an earlier local reference prototype whose receptionist prompts and negation-triage concepts inspired our safety boundaries; all `backend/` and `frontend/` code is built for AWS SDK v3, React 19, Vite, and Express.
