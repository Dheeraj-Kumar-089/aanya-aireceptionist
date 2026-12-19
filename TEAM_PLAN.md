# Aanya — Team Implementation Plan & AWS Service Split (Phases 1–7)

> **Goal:** Bilingual (English / हिन्दी) clinic voice receptionist on AWS for Winter Hacks. Judges watch a 3-minute video—correctness, clinical safety, and a stable live demo are our top priorities.

---

## AWS Service Split Across All 4 Accounts

Core backend services run together under **Member 2's** IAM role so the backend container needs zero cross-account AWS keys. Edge, audio-asset, auth, and event-driven services run cleanly in **Members 1, 3, and 4's** accounts and connect over standard HTTPS / Function URLs (with env-var secrets where needed).

| Member | AWS Services Owned | Integration & Est. Hackathon Cost |
|---|---|---|
| **Member 1**<br>*Backend Core & AI* | • **Amazon Polly (`Kajal` Neural)** (generate pre-cached EN/HI `112` & filler MP3s + local voice testing)<br>• **Amazon S3** (Audio Assets bucket serving pre-cached MP3s over HTTPS)<br>• **Amazon Bedrock (`Nova Lite`)** (local dev/agent testing only) | Pre-cached MP3 URLs via env var; local testing with `aws configure`.<br>**Est. cost:** `< $2` (Polly/Bedrock Free Tier + pennies S3) |
| **Member 2**<br>*Primary AWS Infra Lead* | • **Amazon DynamoDB** (5 tables + GSIs + TTL)<br>• **Amazon ECR + AWS App Runner / ECS Fargate + ALB** (backend hosting)<br>• **Amazon Transcribe Streaming** (`en-IN`, `hi-IN`)<br>• **Amazon Bedrock + Bedrock Guardrails** (production runtime)<br>• **Amazon Polly** (live runtime TTS via IAM role)<br>• **Amazon CloudWatch** (JSON logs + stage latency metrics) | Single IAM Task Role on ECS/App Runner powers all runtime AWS SDK calls.<br>**Est. cost:** `~$3–$6` (mostly Fargate/ALB + Bedrock/Transcribe) |
| **Member 3**<br>*Frontend & Edge AWS* | • **Amazon S3 + CloudFront** (React `frontend/dist` HTTPS hosting)<br>• **Amazon Cognito** *(Tier 2, optional)* (staff `/dashboard` login) | Points to Member 2's backend URL via `VITE_API_BASE_URL` and Member 1's audio S3 URL.<br>**Est. cost:** `< $0.20` (S3/CloudFront/Cognito Free Tier) |
| **Member 4**<br>*Event/Alert AWS, QA & Video* | • **Amazon SNS** *(Tier 2)* (emergency staff email alerts)<br>• **Amazon EventBridge Scheduler + AWS Lambda** *(Tier 2)* (one-time booking reminders)<br>• **Amazon Translate** *(Tier 2)* (Hindi → English symptom translation) | Exposed via lightweight HTTPS **Lambda Function URLs** protected by `WEBHOOK_SECRET` env var.<br>**Est. cost:** `$0.00` (all within AWS Free Tier) |

---

## Code & Deliverable Ownership

| Role | Code / Repo Ownership |
|---|---|
| **Member 1** (*Backend Core & AI*) | `backend/src/` core logic (`safetyGuard`, winter routing, 4 plain tools, Strands/ConverseStream agent adapter, `CallLogs` lifecycle) + pre-cached EN/HI MP3 assets on S3. |
| **Member 2** (*AWS Infra & Cloud*) | `backend/Dockerfile`, `infra/`, AWS Console core stack, `backend/src/utils/cloudwatchLogger.js`, runtime Bedrock Guardrails. |
| **Member 3** (*Frontend & Edge AWS*) | `frontend/` (`pcm-worklet.js`, Tap to talk, EN/HI toggle, live captions, barge-in, latency pill, 3 demo buttons, `/dashboard` SSE + Pre-visit brief modal + masking) + S3/CloudFront + optional Cognito. |
| **Member 4** (*QA, Tier 2 Lambdas, Docs & Video*) | `backend/test/` (WAV voice tests, 40+ red-flag & 15+ negation tests, SSE/concurrency tests), `backend/scripts/verifyDemoScenarios.js`, Tier 2 Lambdas (SNS/Scheduler/Translate), `README.md`, 3-minute demo video. |

---

## Phase-Wise Tasks

### Phase 1: Deploy-First Skeleton & WebSocket Proof
- **Member 1 (Backend Core):** *(Completed)*
  - 5-table DynamoDB schema with GSIs & TTL (`tableSchemas.js`), demo seed data (`seedData.js`), zero-scan `QueryCommand` + `TransactWriteCommand` + 60s TTL cache (`clinic.dao.js`), `POST /api/demo/book`, `POST /api/alerts/:id/ack`, `/ws/voice?mode=echo`, `checkAwsServices.js`, and Phase 1 tests.
- **Member 2 (Primary AWS Infra):**
  - Run `npm run aws:check` in `backend/` to verify Bedrock, Polly `Kajal`, Transcribe, and DynamoDB in your `AWS_REGION`.
  - Run `npm run db:init` and `npm run db:seed` against AWS DynamoDB.
  - Create `backend/Dockerfile` and deploy backend to **App Runner**.
  - **WebSocket Gate:** Test `/ws/voice?mode=echo` through App Runner. If App Runner drops WebSockets, switch backend hosting to **ECS Fargate + ALB** and document why.
- **Member 3 (Frontend & Edge AWS):**
  - Build minimal `/` (health check + WebSocket echo test) and minimal `/dashboard` (reads `GET /api/bookings`, displays `"Demo data"` badge).
  - Set up **Amazon S3 + CloudFront** in your AWS account and deploy `frontend/dist` pointing to Member 2's backend URL.
- **Member 4 (QA & Docs):**
  - Verify live `/health`, `POST /api/demo/book` (DynamoDB write + 409 conflict), and `/ws/voice?mode=echo` on the deployed CloudFront + backend URLs.

---

### Phase 2: Bilingual Voice Pipeline (WAV Fallback → WebSocket Streaming)
- **Member 1 (Backend Core & Audio Assets):**
  - Generate pre-cached EN & HI `112` emergency MP3s + filler MP3s using **Amazon Polly (`Kajal` Neural)** and upload them to your **Amazon S3** audio bucket (share HTTPS URLs).
  - Verify explicit `language` toggle (`en-IN` / `hi-IN`) flows cleanly through `/ws/voice` and `POST /api/voice`, returning measured `{ sttMs, agentMs, pollyMs }`.
- **Member 2 (Primary AWS Infra):**
  - Verify IAM permissions on App Runner / ECS Fargate for `transcribe:StartStreamTranscription` and `polly:SynthesizeSpeech`, and confirm ALB/proxy idle timeout (≥ 120s).
- **Member 3 (Frontend & Edge AWS):**
  - Wire **Tap to talk** mic (`pcm-worklet.js` 16 kHz mono PCM → `/ws/voice`) + **English / हिन्दी** toggle + WAV fallback (`POST /api/voice`).
  - Render live partial/final captions, Polly MP3 playback with `stopAudio()`, and instant **barge-in** when caller starts speaking.
- **Member 4 (QA & Tests):**
  - Add sample 16 kHz WAV fixture (`backend/test/fixtures/sample-16k.wav`) and write `backend/test/voice.test.js` testing `POST /api/voice`, `ttsService`, and `/ws/voice` timings.
  - Test live mic in English and Hindi on Chrome/Edge and verify barge-in stops audio immediately.

---

### Phase 3: Deterministic `safetyGuard` + Winter Routing + Tests
- **Member 1 (Backend Core):**
  - Expand `safetyGuard(text, languageHint)` → `{ triggered, category, matchedTerm }` in `safetyTriage.js` to cover all **9 categories** in EN, Hinglish, and Devanagari (including stroke signs, blue lips, high-fever confusion, and suicidal statements), staying conservative on ambiguity.
  - Implement pure `routeDepartment(symptoms)` (`General Medicine` → Dr. Ambuj Garg; `Pulmonology` → Dr. Neeraj Jain).
  - Ensure partial-transcript red-flag interrupt aborts agent/TTS, triggers pre-cached `112` audio, writes `EMERGENCY` (`acknowledged: false`), and pushes red SSE alert.
- **Member 2 (Primary AWS Infra):**
  - Configure `EMERGENCY_AUDIO_EN_URL` / `EMERGENCY_AUDIO_HI_URL` (pointing to Member 1's S3 MP3s) in deployed backend env vars and verify live playback.
- **Member 3 (Frontend & Edge AWS):**
  - Handle emergency interrupt messages in caller UI: stop audio immediately, play pre-cached `112` MP3, show red `Call 112` banner, and halt further booking in that session.
- **Member 4 (QA & Tests):**
  - Add **40+ red-flag test cases** (all 9 categories across EN/Hinglish/Devanagari), **15+ negation test cases**, and routing tests in `backend/test/safetyTriage.test.js`.

---

### Phase 4: Strands Agent + Tools + CloudWatch Observability
- **Member 1 (Backend Core):**
  - Extract the 4 plain tool functions into `backend/src/tools/` (`findSlots`, `bookSlot`, `escalateToStaff`, `getWinterAdvisory`).
  - Implement `runAgent(messages, tools, onSentence)` with `StrandsAdapter` (`@strands-agents/sdk` + `zod`, primary) and `ConverseStreamAdapter` (fallback) via `AGENT_MODE=strands|converse` (test against your own Bedrock `Nova Lite` dev account first; default to `converse` if Strands streaming/tool-calling is flaky).
- **Member 2 (Primary AWS Infra & Observability):**
  - Add standalone `backend/src/utils/cloudwatchLogger.js` (structured JSON logs for call start/end, `safetyGuard` triggers, tool calls/results + `PutMetricData` for `sttMs`, `agentMs`, `pollyMs`).
  - Verify Bedrock access, IAM `bedrock:InvokeModel*` + `cloudwatch:PutMetricData`, and confirm JSON tool-call logs appear in CloudWatch Logs.
- **Member 3 (Frontend & Edge AWS):**
  - Display clear `Listening` / `Thinking` / `Speaking` states and the measured latency pill: `"STT x ms | Agent y ms | Polly z ms | Red-flag check: Clear"`.
- **Member 4 (QA & Tests):**
  - Expand `backend/test/` to test Strands/Converse tool calls, `"slot taken"` recovery, medical-advice refusal, and 20-way parallel `bookSlot` concurrency; capture CloudWatch JSON log screenshots for the demo video.

---

### Phase 5: Staff Dashboard + SSE + Call Lifecycle
- **Member 1 (Backend Core):**
  - Enforce `CallLogs` lifecycle (`IN_PROGRESS` at call start → system-set `BOOKED` / `EMERGENCY` / `INFO` / `DROPPED` at end, never from LLM text).
- **Member 2 (Primary AWS Infra):**
  - Verify `/api/events` SSE stays connected on deployed ECS Fargate/App Runner without response buffering.
- **Member 3 (Frontend & Edge AWS):**
  - Build `/dashboard` (`ClerkQueue.tsx`):
    - **Top Live Strip:** Active call status, today's bookings count, RED unacknowledged emergency cards + **Acknowledge** button (`POST /api/alerts/:id/ack`).
    - **Single Call Table:** IST time (`"24 Oct, 10:30 AM"`), language badge, patient name, **masked phone (`92350•••86`)**, doctor/department, outcome badge, short summary, **Pre-visit brief** button.
    - **Pre-visit Brief Modal:** Patient name, language, symptoms in patient's words, routed department, booked slot, red-flag check (`Clear`/`Triggered`), `"Demo data. Not a diagnosis."`.
    - SSE auto-reconnect + 2-second polling fallback; redeploy updated build to S3 + CloudFront.
- **Member 4 (QA & Tests):**
  - Write SSE, `CallLogs` lifecycle, and alert acknowledgement tests; verify phone masking, IST formatting, and SSE fallback on CloudFront.

---

### Phase 6: Caller UI Polish & End-to-End Demo Verification
- **Member 1 (Backend Core):**
  - Fix any backend edge cases uncovered during live QA.
- **Member 2 (Primary AWS Infra):**
  - Deploy final Phase 6 backend image and verify live `/health`, `/ws/voice`, and `/api/events`.
- **Member 3 (Frontend & Edge AWS):**
  - Polish `/` Caller UI: large **"Tap to talk"** button, **English / हिन्दी** toggle, 1-line instruction, `"Demo data"` badge, *"This is not medical advice. In an emergency call 112."* disclaimer, and **3 big one-click demo buttons** (English booking, Hindi booking, Chest pain emergency) wired to the real backend pipeline; publish to S3 + CloudFront.
- **Member 4 (QA & Scripts):**
  - Write and run `backend/scripts/verifyDemoScenarios.js` against the live backend URL asserting `BOOKED`, `BOOKED`, `EMERGENCY`.
  - Test all 3 demo buttons + mic voice across desktop & mobile browsers.

---

### Phase 7: Tier 2 Add-Ons (One at a Time) & Final Submission
*(Each add-on is tested independently and removed if flaky.)*
- **Member 1 (Backend Core):**
  - Hook verified Tier 2 webhook URLs/env vars (`SNS_WEBHOOK_URL`, `SCHEDULER_WEBHOOK_URL`, `TRANSLATE_WEBHOOK_URL`, `GUARDRAIL_ID`) cleanly into backend flows.
- **Member 2 (Primary AWS Infra):**
  - Create **Bedrock Guardrail (`GUARDRAIL_ID`)** blocking diagnosis/medication advice and attach it in deployed backend env vars.
- **Member 3 (Frontend & Edge AWS):**
  - Play Member 1's S3 filler MP3s during tool calls; display translated English + original Hindi symptoms in the Pre-visit brief modal; add optional **Amazon Cognito** staff login for `/dashboard` (or show `"Demo staff view"`).
- **Member 4 (Event/Alert AWS, Docs & Video):**
  - Deploy 3 lightweight Free-Tier **Lambda Function URLs** in your AWS account (`WEBHOOK_SECRET`-protected):
    1. **Amazon SNS** emergency email notifier (`SNS_WEBHOOK_URL`).
    2. **EventBridge Scheduler + Reminder Lambda** (`SCHEDULER_WEBHOOK_URL`) that posts pre-appointment reminders back to Member 2's `/api/reminders/internal`.
    3. **Amazon Translate** endpoint (`TRANSLATE_WEBHOOK_URL`) translating Hindi symptoms to English for the Pre-visit brief.
  - Finalize `README.md` ("Judge in 90 seconds", Mermaid diagram, AWS service table, env vars, honest limitations, Demo data / non-medical-device note).
  - Record and edit the **3-minute demo video** (EN booking → HI booking → Chest pain mid-sentence interrupt + `112` audio → `/dashboard` live alert & Pre-visit brief → CloudWatch JSON tool logs).

---

### Phase Exit Gate (Run Before Every Next Phase)
1. **Tests (`Member 1` + `Member 4`):** `npm test` (`node --test`) 100% passing.
2. **Frontend (`Member 3`):** `pnpm exec tsc -p tsconfig.app.json --noEmit` and `pnpm build` 100% passing.
3. **Cloud (`Member 2` + `Member 3`):** Deployed CloudFront URL, `/health`, `/ws/voice`, and `/api/events` verified live.
4. **QA (`Member 4`):** End-to-end phase scenarios verified on the live URL.
