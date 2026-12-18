# Aanya — Sub-Second Bilingual Clinical Voice Receptionist (100% AWS)

Aanya is an AWS-powered, voice-first bilingual (**Indian English + Hindi/Hinglish**) clinical receptionist for **Aanya Winter Care Clinic, Delhi**. Built for elderly citizens during cold, foggy winter mornings—zero hold music, sub-second voice turnaround, deterministic medical red-flag interrupts, atomic DynamoDB slot locking, and a live SSE Staff Command Dashboard.

---

## Judge in 90 Seconds

1. **Start Backend (`backend/`):**
   ```powershell
   cd backend
   npm install
   # Local zero-setup mode: STORAGE_MODE=memory, AI_PROVIDER=mock
   # Live AWS mode: STORAGE_MODE=dynamodb, AI_PROVIDER=bedrock (with AWS CLI/IAM creds configured)
   npm run dev
   ```
2. **Start Frontend (`frontend/`):**
   ```powershell
   cd frontend
   pnpm install
   pnpm dev
   ```
3. **Run the 3-Step Ramesh Demo (`http://localhost:5173`):**
   - Open `Talk to Aanya` (`/`) and click **`Demo 1: Ramesh (EN Fever)`** (or **`Demo 2: रमेश (Hindi बुखार)`**), then confirm `"Yes, book the first slot"` / `"हाँ पहला स्लॉट बुक कर दो"`.
   - Open **`Staff Dashboard`** (`/dashboard`) in a second tab to watch **Live Active Calls**, **Confirmed Bookings with Doctor Pre-Visit Brief**, and **Mid-Call Disconnect Callback Alerts** update in `< 50ms` over **SSE (`/api/events`)**.
   - Click **`Demo 3: Chest Pain (Emergency)`** (or speak *"chest pain"* / *"सीने में दर्द"* into the mic): deterministic triage immediately shares `112`, `108`, `08448025624`, and `09350538741` and pushes a critical red alert to `/dashboard`.

---

## AWS Architecture

```mermaid
flowchart LR
    U["Caller Browser\n(React + pcm-worklet.js)"] -->|16 kHz PCM WebSocket /ws/voice\nor WAV /api/voice| B["Backend Express + WS\n(AWS App Runner)"]
    S["Staff Dashboard /dashboard"] <-->|SSE <50ms /api/events| B
    B -->|IdentifyLanguage en-IN / hi-IN| T["Amazon Transcribe Streaming"]
    T -->|Partial + Final Transcript| G["Deterministic Safety Guard\n(EN + Hinglish + Devanagari + Negation)"]
    G -->|Clear| L["Amazon Bedrock\n(ConverseStream + Tool Use)"]
    G -->|Red Flag <100ms Interrupt| P["Amazon Polly\n(Kajal Neural + Pre-Cached MP3s)"]
    L --> P
    L <-->|Atomic ConditionExpression\n5 Tables| D["Amazon DynamoDB\n(Doctors, Slots, Bookings, CallLogs, Advisories)"]
    U -->|Static Hosting| CF["Amazon S3 + CloudFront"]
```

---

## Key Capabilities

- **Zero Dead-Air Bilingual Voice (100% AWS):** `frontend/public/pcm-worklet.js` streams 16 kHz Int16 PCM over `/ws/voice` to Amazon Transcribe Streaming (`IdentifyLanguage: en-IN, hi-IN`) with 16 kHz WAV HTTP fallback (`POST /api/voice`) and browser `SpeechRecognition`/`speechSynthesis` fallback when offline. Amazon Bedrock `ConverseStream` streams concise 1–2 sentence plain-text replies, and Amazon Polly (`Kajal`, `neural`) speaks with instant barge-in `stop()` and `< 50ms` pre-cached filler MP3s.
- **Mid-Sentence Emergency Interrupt (`< 100ms`) with Clause-Level Negation:** Deterministic scanning across English, Hinglish, and Devanagari Hindi interrupts immediately on red flags (`chest pain`, `trouble breathing`, `seene me dard`, `सीने में दर्द`, `सांस नहीं`) while respecting clause-level negations (`"No chest pain, just fever"` / `"Seene me dard nahi hai, bas bukhar hai"` -> Clear).
- **Winter-Smart Routing & Atomic Slot Locking:** Routes fever/cold/viral symptoms to **Dr. Ambuj Garg (General Medicine)** and wheezing/COPD/chronic cough to **Dr. Neeraj Jain (Pulmonology)**, handles Sunday closures, caps voice options to 2 slots/doctor, and prevents double-booking using DynamoDB `ConditionExpression`.
- **Live SSE Staff Dashboard & Disconnect Watchdog (`/dashboard`):** Streams active calls, critical emergency escalations, abnormal mid-call disconnect callback alerts, confirmed bookings with 1-line **Doctor Pre-Visit Briefs**, and winter advisories in `< 50ms`.

---

## Automated Verification

```powershell
cd backend
npm test
```
Runs `node --test test/*.test.js` covering clause-level negation & bilingual red-flag triage, Sunday-closed & doctor symptom routing, atomic double-booking rejection, disconnect callback watchdog, English & Hindi booking API flows, and live SSE `/api/events` streaming.

```powershell
cd frontend
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm build
```

---

## Reuse Note

- `bolna/` (excluded via `.gitignore`) was an earlier local reference prototype whose conversational/triage concepts (`server_prompts.txt`, `triage_rules.md`, `emergencyCheck.js` negation idea) inspired Aanya's clinical safety boundaries.
- All code in `backend/` and `frontend/` is a fresh 100% AWS implementation built for Winter Hacks using AWS SDK v3 (`DynamoDB`, `Bedrock Runtime`, `Transcribe Streaming`, `Polly`), Node.js ESM + Express + WebSockets + SSE, and React 19 + Vite + TypeScript + Tailwind + shadcn/ui.
