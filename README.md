# Aanya — Bilingual Clinical Voice Receptionist (AWS)

We built Aanya on AWS as a voice-first clinic receptionist for older patients calling in on busy winter mornings. She handles Indian English, Hindi, and Hinglish without making callers sit through hold music or menu trees. If a caller mentions a red-flag symptom, a deterministic safety check cuts in with a 112 emergency alert before the AI even responds. Behind the scenes, DynamoDB keeps bookings, reschedules, and cancellations strictly atomic so slots never clash, and clinic staff can watch everything live on a dashboard streamed over SSE.

> **Disclaimer:** This project uses **synthetic demo data** (demo doctors, patients, and phone numbers). It is **not a medical device**, never diagnoses conditions or recommends medication, and never places real emergency calls—it advises callers to dial `112` and alerts clinic staff on `/dashboard`.

---

## What Aanya Does

### Natural Bilingual Voice Calls
Callers don't have to pick a language upfront or press buttons to switch between English, Hindi, and Hinglish (`AUTO` / `EN` / `हिन्दी`). Everyday Hinglish words like *"doctor"* or *"slot"* won't accidentally flip a Hindi call back to English.

Audio streams straight from the mic as 16 kHz PCM over WebSockets (`/ws/voice` via `pcm-worklet.js`) into Amazon Transcribe Streaming (`en-IN` / `hi-IN`), showing live partial and final captions. If WebSockets drop, it falls back to HTTP WAV (`POST /api/voice`). After a single tap, voice-activity detection (VAD) cuts off after roughly a second of silence, plays Aanya's response through Amazon Polly (`Kajal` Neural), and starts listening again 350ms later—with barge-in support if the caller interrupts. Switching browser tabs pauses the mic automatically, there's a Stop/Cancel button during processing, and only the inner chat box scrolls so the rest of the screen stays put.

### Hardcoded Emergency Safety (`112`)
Before any transcript reaches the AI model, a pure-code `safetyGuard` (`backend/src/services/safetyTriage.js`) screens it across **9 red-flag categories** in English, Hinglish, and Devanagari—covering variations like chest pain, pressure, and tightness. Clause-level negation checks make sure phrases like *"no chest pain"* or *"सीने में दर्द नहीं है"* don't cause false alarms.

When a real red flag hits, Aanya cuts off any AI generation or speech output immediately, plays a pre-cached `112` emergency message, locks booking for that session, logs an `EMERGENCY` entry in `CallLogs`, and pins a red alert card to `/dashboard` until staff acknowledge it.

On top of that, a few practical guardrails keep conversations clean: caller name and phone number stick across language switches, hyphenated and `+91` numbers parse cleanly, mentioning a doctor's name (like *"Dr. Rohit Verma's slot"*) won't overwrite the patient's name, leaked `<thinking>` tags get stripped out, and raw slot IDs never show up in chat.

### Conflict-Free Booking & Live Staff Dashboard (`/dashboard`)
Callers can check open slots, book, reschedule (swapping the new slot in and freeing the old one in one step), and cancel across **4 demo doctors**:
- Dr. Ambuj Garg — General Medicine
- Dr. Priya Sharma — General Medicine
- Dr. Neeraj Jain — Pulmonology
- Dr. Rohit Verma — Geriatric Care

DynamoDB `TransactWriteCommand` with `ConditionExpression` prevents double-bookings, which we stress-tested with 20 parallel requests hitting the same slot.

Staff track everything in real time on a Swiss-style, hospital-green `/dashboard` powered by **SSE (`/api/events`)** with an automatic **2-second polling fallback**:
- Filter calls by outcome (`ALL`, `EMERGENCY`, `BOOKED`, `RESCHEDULED`, `CANCELLED`, `DROPPED`, `INFO`) with live counts.
- Sort by `NEWEST`, `OLDEST`, or `PRIORITY` (unacknowledged emergencies stay pinned at the top).
- Acknowledge `112` alerts, follow up on dropped calls, view the **Pre-visit Brief** modal, and reschedule or cancel appointments right from the queue.
- Built-in phone masking, IST timestamps, and automatic cleanup for stale `IN_PROGRESS` calls.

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