# Aanya — Bilingual Clinical Voice Receptionist (AWS)

We built Aanya on AWS as a voice-first clinic receptionist for older patients calling in on busy winter mornings. She handles Indian English, Hindi, and Hinglish without making callers sit through hold music or menu trees. If a caller mentions a red-flag symptom, a deterministic safety check cuts in with a 112 emergency alert before the AI even responds. Behind the scenes, DynamoDB keeps bookings, reschedules, and cancellations strictly atomic so slots never clash, and clinic staff can watch everything live on a dashboard streamed over SSE.

> **Disclaimer:** This project uses **synthetic demo data** (demo doctors, patients, and phone numbers). It is **not a medical device**, never diagnoses conditions or recommends medication, and never places real emergency calls—it advises callers to dial `112` and alerts clinic staff on `/dashboard`.

---

## What Aanya Does

### Bilingual Voice Calls
Callers speak naturally in English, Hindi, or Hinglish (`AUTO` / `EN` / `हिन्दी`) without toggling languages, and loanwords like *"doctor"* or *"slot"* won't flip a Hindi call to English. Audio streams as 16 kHz PCM over WebSockets (`/ws/voice`) to Amazon Transcribe Streaming (`en-IN` / `hi-IN`) with live captions and an HTTP WAV fallback (`/api/voice`). One tap starts a hands-free loop: VAD stops after ~1s of silence, Amazon Polly (`Kajal` Neural) replies, and listening resumes 350ms later with barge-in support. The mic pauses on tab switch, includes a Stop/Cancel button, and scrolls only the inner chat box.

### Hardcoded `112` Safety Guard
Before any transcript reaches the AI, `safetyGuard` (`backend/src/services/safetyTriage.js`) checks **9 red-flag categories** in English, Hinglish, and Devanagari (including chest pain, pressure, and tightness) with negation checks so phrases like *"no chest pain"* don't false-trigger. When triggered, it stops AI/TTS output immediately, plays pre-cached `112` audio, locks booking, logs an `EMERGENCY` entry in `CallLogs`, and pins a red alert on `/dashboard` until acknowledged. It also preserves caller name/phone across language switches, parses `+91` numbers, avoids overwriting the caller's name with a doctor's name, strips `<thinking>` tags, and hides raw slot IDs.

### Atomic Booking & Live Dashboard (`/dashboard`)
Callers can check, book, reschedule (swapping slots atomically), and cancel appointments across **4 demo doctors**:
- Dr. Ambuj Garg — General Medicine
- Dr. Priya Sharma — General Medicine
- Dr. Neeraj Jain — Pulmonology
- Dr. Rohit Verma — Geriatric Care

DynamoDB `TransactWriteCommand` + `ConditionExpression` stops double-bookings (verified with 20 parallel requests). The hospital-green `/dashboard` updates live via **SSE (`/api/events`)** with a **2-second polling fallback**, offering outcome filters (`ALL`, `EMERGENCY`, `BOOKED`, `RESCHEDULED`, `CANCELLED`, `DROPPED`, `INFO`), `NEWEST` / `OLDEST` / `PRIORITY` sorting, `112` alert acknowledgements, dropped-call follow-ups, a **Pre-visit Brief** modal, direct reschedule/cancel actions, phone masking, IST timestamps, and stale `IN_PROGRESS` cleanup.

---

## Testing

1. **Execution Plan:** [TEAM_PLAN.md](TEAM_PLAN.md)
2. **Start Locally (`backend/` + `frontend/`):**
   ```powershell
   # Terminal 1 — Backend (http://localhost:3000)
   cd backend
   npm install
   npm run dev
   ```
   ```powershell
   # Terminal 2 — Frontend (http://localhost:5173)
   cd frontend
   npm install   # or: pnpm install
   npm run dev   # or: pnpm dev
   ```
3. **Test the 3 Core Scenarios (`http://localhost:5173`):**
   - **English Booking + Reschedule (Demo 1):** Fever/cough → routes to **Dr. Ambuj Garg (General Medicine)** → atomic booking → reschedule to another slot and confirm the old slot is released.
   - **Hindi / Auto EN ↔ HI Booking (Demo 2):** Speak or tap **हिन्दी** / **Demo 2** → switches automatically, keeps caller memory, and logs a Pre-visit brief.
   - **Emergency Interrupt (Demo 3):** Tap **Demo 3** (or say *"severe chest pain"* / *"सीने में दर्द"*) → deterministic `safetyGuard` aborts AI pre-LLM, plays pre-cached `112` audio, and pushes a red alert to `/dashboard` until acknowledged.

---

## System Architecture

```mermaid
flowchart LR
    U["Caller Browser\n(React 19 + pcm-worklet.js\nContinuous Voice + AUTO/EN/HI + 3 Demos)"] -->|"16 kHz PCM WS /ws/voice\nor WAV POST /api/voice"| B["Backend Server\n(Node.js + Express + ws\nApp Runner / ECS Fargate + ALB)"]
    S["Staff Dashboard /dashboard\n(Filters, Sort, Brief, Cancel/Reschedule)"] <-->|"SSE /api/events\n(2s Polling Fallback)"| B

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

## AWS Stack & Services

### AWS Open Source
- **Strands Agents SDK (`@strands-agents/sdk`):** Primary receptionist agent loop and tool execution, with fallback adapter to direct Bedrock `ConverseStream`.
- **AWS SDK for JavaScript v3:** Modular clients for Bedrock Runtime, Transcribe Streaming, Polly, DynamoDB (`lib-dynamodb`), and CloudWatch.
- **Model Context Protocol Client (`@modelcontextprotocol/client`):** Included in backend dependencies for tool interoperability.

### AWS Services
| AWS Service | Role in Aanya |
|---|---|
| **Amazon Transcribe Streaming** | Converts live 16 kHz PCM audio (`en-IN` / `hi-IN`) into partial and final transcripts. |
| **Amazon Bedrock** | Powers receptionist reasoning and clinic tool calling (`AGENT_MODE=strands\|converse`, optional `GUARDRAIL_ID`). |
| **Amazon Polly (`Kajal` Neural)** | Synthesizes warm Indian English and Hindi MP3 replies plus pre-cached `112` emergency and filler clips (`npm run audio:generate`). |
| **Amazon DynamoDB** | 5 tables (`Doctors`, `Slots` with GSIs, `Bookings`, `CallLogs` with TTL + GSI, `Advisories`); enforces atomic booking, rescheduling, and cancellation via `TransactWriteCommand` + `ConditionExpression`. |
| **Amazon CloudWatch** | Captures structured JSON logs for call lifecycles, `safetyGuard` triggers, tool calls, and stage latency metrics (`backend/src/utils/cloudwatchLogger.js`). |
| **ECS Fargate + ALB / App Runner** | Containerized backend deployment target with IAM policy configs in `infra/aanya-task-policy.json` and `infra/ecs-trust-policy.json`. |
| **Amazon S3 + CloudFront** | Hosts the React + Vite frontend over HTTPS and optional pre-cached filler/emergency MP3s. |
| **Amazon SNS** *(Tier 2 optional)* | Emergency alert email notifications via webhook hook. |
| **EventBridge Scheduler + Lambda** *(Tier 2 optional)* | Pre-appointment reminders posted to `/api/reminders/internal`. |
| **Amazon Translate** *(Tier 2 optional)* | English translation alongside original Hindi symptoms in Pre-visit briefs. |

---

## Backend API & WebSocket Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Service status, `storageMode`, `aiProvider`, `agentMode`, and `region`. |
| `WS` | `/ws/voice` | Live 16 kHz PCM streaming voice session with partial transcripts, barge-in cancel, and `112` interrupt frames. |
| `POST` | `/api/voice` | WAV upload fallback (`audio/*` or `application/octet-stream`, up to 10 MB). |
| `POST` | `/api/chat` | Text/demo-scenario turn processed through `safetyGuard` → agent → optional Polly audio. |
| `POST` | `/api/tts` | On-demand Polly TTS synthesis. |
| `GET` | `/api/tts/clip/:clipKey` | Serves pre-cached emergency/filler audio clips. |
| `GET` | `/api/doctors` · `/api/slots` · `/api/advisories` | Clinic roster, slot availability, and bilingual winter advisories. |
| `GET` | `/api/bookings` · `/api/bookings/lookup` | List or look up patient appointments. |
| `POST` | `/api/bookings` · `/api/demo/book` | Create an atomic slot booking. |
| `POST` | `/api/bookings/:bookingId/reschedule` | Atomically move a booking to a new slot and release the old one. |
| `POST` | `/api/bookings/:bookingId/cancel` | Atomically cancel a booking and release the slot. |
| `GET` | `/api/dashboard` · `/api/call-logs` · `/api/escalations` | Staff dashboard snapshot, call logs, and emergency escalations. |
| `GET` | `/api/events` | Real-time Server-Sent Events stream for `/dashboard`. |
| `POST` | `/api/alerts/:id/ack` | Acknowledge an emergency alert. |
| `POST` | `/api/calls/:callId/end` · `/disconnect` · `/callback-resolved` | Call lifecycle tracking and dropped-call callback resolution. |
| `POST` | `/api/calls/cleanup-stale` | Cleans up stale `IN_PROGRESS` call records. |
| `POST` | `/api/reminders/internal` | Internal webhook for Tier 2 appointment reminders. |

---

## Honest Limitations & Reuse Note

- **Demo Scope:** Uses synthetic clinic data; does not verify caller identity, process payments, diagnose conditions, or dispatch real ambulances.
- **Voice Environment:** Live streaming requires browser microphone permission and active AWS credentials/region support for Transcribe Streaming, Bedrock, and Polly `Kajal`.