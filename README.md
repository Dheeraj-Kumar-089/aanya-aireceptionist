<div align="center">

# Aanya

**Winter morning, jammed clinic line, no hold music. Just someone who picks up.**

A bilingual (**English · Hindi · Hinglish**) voice-first AI receptionist for **Aanya Winter Care Clinic (Demo)**.
Book, reschedule, or cancel real slots by voice—while deterministic code catches `112` emergencies before the AI replies
and updates clinic staff live.

![React](https://img.shields.io/badge/React-19-15803D?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20ws-339933?logo=nodedotjs&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECS%20%C2%B7%20Bedrock%20%C2%B7%20Polly%20%C2%B7%20DynamoDB-FF9900?logo=amazonaws&logoColor=white)
![Tests](https://img.shields.io/badge/tests-22%20passing-15803D)

*Built for AWS WinterHacks.*

**[Live Caller Desk](https://d3qbmh3gvgq348.cloudfront.net)** · **[Staff Dashboard](https://d3qbmh3gvgq348.cloudfront.net/dashboard)** · **[Health Check](https://d3qbmh3gvgq348.cloudfront.net/health)**

</div>

---

## Why Aanya?

It's 6:42 AM on a freezing winter morning in Delhi. Clinic lines are jammed, callers sit behind *"press 1, press 2"* menus, and elderly patients repeat their details while hoping a slot isn't already taken.

**Aanya** replaces hold music with a calm bilingual receptionist that answers immediately, keeps hard guarantees in code instead of prompts, and gives reception staff a live view of every call.

```mermaid
journey
    title Three demo calls on a winter morning
    section Rohan (EN)
      Fever & cough, books 10:30 AM: 5: Rohan
      Moves to 11:30 AM (10:30 freed): 5: Rohan
    section Shurubi (EN ↔ HI)
      Switches to Hindi mid-call: 5: Shurubi
      Keeps identity separate from doctor: 5: Shurubi
    section Urgent caller
      Says severe chest pain: 1: Caller
      safetyGuard plays 112 & alerts staff: 5: Aanya
```

*All doctors, patients, and phone numbers are **synthetic demo data**.*

## Features

| Feature | What it does |
|---|---|
| **Auto EN ↔ HI ↔ Hinglish** | `AUTO` / `EN` / `हिन्दी` toggle plus automatic mid-call switching; loanwords (*"doctor"*, *"slot"*) don't break Hindi replies. |
| **Hands-free voice** | 16 kHz PCM streaming (`/ws/voice`) via `pcm-worklet.js`, ~1s VAD auto-stop, barge-in, continuous auto-listen after replies, and WAV fallback (`POST /api/voice`). |
| **Pre-LLM `112` safety** | Pure-code `safetyGuard` checks **9 red-flag categories** (+ ambulance requests) in EN/Hinglish/Hindi with negation handling (*"no chest pain"* won't trigger). |
| **Atomic appointments** | Check availability, **book**, **reschedule** (swap + free old slot), and **cancel** across 4 demo doctors—zero double-bookings. |
| **Real-world guards** | Remembers caller details across language switches, parses hyphenated/`+91` phones, prevents doctor names from overwriting caller names, strips `<thinking>` tags, and blocks raw slot IDs. |
| **Staff Dashboard** | `/dashboard` streams live calls over **SSE** (2s polling fallback) with outcome filters (`EMERGENCY`, `BOOKED`, `RESCHEDULED`, `CANCELLED`, `DROPPED`, `INFO`), priority sort, Pre-visit brief, direct cancel/reschedule, and alert acknowledgement. |
| **Mic & UX safeguards** | Auto-pauses mic on tab switch/window blur, offers instant **Stop / Cancel** during processing, and scrolls only the inner chat container. |

**Demo doctors:** Dr. Ambuj Garg & Dr. Priya Sharma *(General Medicine)* · Dr. Neeraj Jain *(Pulmonology)* · Dr. Rohit Verma *(Geriatric Care)*

## How it works

```mermaid
flowchart LR
    A([Caller mic]) --> B["16 kHz PCM /ws/voice<br/>or WAV /api/voice"]
    B --> C["Transcribe Streaming<br/>en-IN / hi-IN"]
    C --> D{"safetyGuard<br/>9 categories + negation"}
    D -- "Red flag" --> E["Abort AI + cached 112 MP3<br/>EMERGENCY log + SSE alert"]
    D -- "Clear" --> F["Winter router"]
    F --> G["Strands / Bedrock ConverseStream<br/>+ clinic tools"]
    G <--> H[("DynamoDB<br/>5 tables + atomic Tx")]
    G --> I["Tag filter + Polly Kajal MP3"]
    I --> J([Play & auto-listen])
```

## AWS architecture

```mermaid
flowchart LR
    U["React 19 Frontend\n(pcm-worklet.js)"] -->|"HTTPS / WSS / SSE"| CF["CloudFront + S3"]
    CF -->|"/api/*, /ws/*, /health"| ALB["ALB + ECS Fargate\n(Node.js + Express + ws)"]
    ALB --> T["Transcribe Streaming"]
    ALB --> B["Bedrock (Nova Lite)\n+ Strands Agents"]
    ALB --> P["Polly (Kajal Neural)"]
    ALB --> D["DynamoDB (5 tables)"]
    ALB --> CW["CloudWatch"]
    ALB -.->|"Tier 2 optional"| T2["SNS · EventBridge + Lambda · Translate"]
```

- **AWS Open Source:** **Strands Agents SDK** (`@strands-agents/sdk`), **AWS SDK for JS v3**, and `@modelcontextprotocol/client`.
- **Region:** Mumbai (`ap-south-1`).

| Service | Role |
|---|---|
| **Amazon S3 + CloudFront** | Serves the React frontend over HTTPS, proxies `/api/*`, `/ws/*`, `/health`, and hosts pre-cached audio clips. |
| **ECS Fargate + ALB** | Runs the Express + WebSocket + SSE backend (`infra/aanya-task-policy.json`, `infra/ecs-trust-policy.json`). |
| **Amazon Transcribe Streaming** | Live 16 kHz PCM speech-to-text (`en-IN` / `hi-IN`). |
| **Amazon Bedrock** | Agent reasoning and tool execution (`AGENT_MODE=strands\|converse`, optional `GUARDRAIL_ID`). |
| **Amazon Polly (`Kajal` Neural)** | Indian English & Hindi MP3 replies + pre-cached `112` emergency/filler clips. |
| **Amazon DynamoDB** | `Doctors`, `Slots` (GSIs), `Bookings`, `CallLogs` (TTL + GSI), `Advisories` with atomic transactions. |
| **Amazon CloudWatch** | Structured JSON logs for call lifecycle, safety triggers, tool calls, and stage latency. |
| **SNS · EventBridge + Lambda · Translate** | Optional Tier 2 hooks (staff email alerts, appointment reminders, Hindi-to-English brief translation). |

## Try it

**Live demo (no setup):** Open **[Caller Desk](https://d3qbmh3gvgq348.cloudfront.net)** or **[Staff Dashboard](https://d3qbmh3gvgq348.cloudfront.net/dashboard)**.

**3 flows to test:**
1. **Book + reschedule (English):** Fever/cough → Dr. Ambuj Garg → book a slot → move it to another slot and confirm the old slot reopens.
2. **Auto EN ↔ HI + memory:** Switch to Hindi/Hinglish mid-call; caller name and phone stay intact.
3. **`112` emergency interrupt:** Say or tap *"severe chest pain"* → pre-LLM `safetyGuard` plays `112` audio, locks booking, and pushes a red alert to `/dashboard`.

**Run locally:** Copy `backend/.env.example` → `backend/.env` (`STORAGE_MODE=memory`, `AI_PROVIDER=mock` works offline) and `frontend/.env.example` → `frontend/.env.local`.

```powershell
# Terminal 1 — Backend (http://localhost:3000)
cd backend && npm install && npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend && npm install && npm run dev
```

For live DynamoDB and Polly clips in `backend/`: `npm run db:init`, `npm run db:seed`, `npm run aws:check`, `npm run audio:generate`.

## Quality

| Check | Result |
|---|---|
| Backend tests (`npm test`, 4 suites: `api`, `cancelReschedule`, `clinicService`, `safetyTriage`) | **22 / 22 passing** |
| Frontend TypeScript (`tsc --noEmit`) | Clean (0 errors) |
| Frontend build (`vite build`) | Clean |

Covers 20-way parallel double-booking prevention, atomic cancel/reschedule swap, all 9 red-flag categories + negation across EN/Hinglish/Devanagari, chunk-split `<thinking>` tag filtering, mid-call Hindi switch, dropped-call watchdogs, and stale call cleanup.

## Safety, privacy & limitations

- **Not a medical device:** Synthetic demo data only; never diagnoses, prescribes, verifies identity, or dispatches ambulances (instructs callers to dial `112` / `108` and alerts staff).
- **Privacy & security:** Phone numbers are masked on `/dashboard`.

## Repository

| Path | What |
|---|---|
| [`frontend/`](frontend) | React 19 + Vite + TypeScript UI, AudioWorklet voice hook, `/dashboard` |
| [`backend/src/`](backend/src) | Express + WebSocket API, `safetyGuard`, routing, Strands/Bedrock adapter, DynamoDB DAO, SSE, CloudWatch logger |
| [`backend/scripts/`](backend/scripts) | AWS preflight check and Polly audio generator |
| [`backend/test/`](backend/test) | 4 `node --test` suites (22 tests) |
| [`infra/`](infra) | ECS IAM task & trust policies |
| [`docs/readme/`](docs/readme) | Live app screenshots shown in this README |
