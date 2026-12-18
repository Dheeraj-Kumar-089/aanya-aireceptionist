# Aanya Winter Care Receptionist (with livelyLife)

## What Has Been Done
* **Frontend (`frontend/`):** The **livelyLife** app is now in place and connected to **Supabase** for user accounts and wellness features.
* **Backend (`backend/`):** The existing **Aanya Receptionist** backend is unchanged and still built for **AWS DynamoDB** (clinic schedules, doctor slots, bookings, call logs, and triage escalations).


---

## How the Two Parts Work Together
To finish quickly for the **Amazon Winter Hack**, we are keeping both databases separate:
* **Supabase** stays with `frontend/` (login, user profiles, wellness features).
* **AWS DynamoDB** stays with `backend/` (doctors, slots, bookings, call logs, and triage).
* The frontend will simply call the **Aanya backend API** for clinic triage and booking.

---

## What to Do Next (Based on What You Already Have)

### 1. AWS & DynamoDB Setup
* **If AWS & DynamoDB tables are already set up:**
  * **Do:** Reuse your existing AWS account, region, and tables. Point the backend’s environment settings to them.
  * **Don’t:** Do not recreate tables, overwrite existing data, or rewrite the backend routes/logic.
* **If you need a fresh AWS database:**
  * **Do:** Create a fresh DynamoDB setup in AWS, initialize the required tables (`Doctors`, `Slots`, `Bookings`, `CallLogs`, `Advisories`), and point the backend settings to that new region/prefix.
  * **Don’t:** Do not commit any AWS keys or `.env` files to GitHub.

### 2. Backend Hosting & AI Model
* **If the backend is already deployed on AWS:**
  * **Do:** Share the live backend API URL with the team and make sure your AI model (Amazon Bedrock) is connected to the triage route.
  * **Don’t:** Do not rebuild the server from scratch.
* **If the backend is not deployed yet:**
  * **Do:** Host the `backend/` folder on AWS, add the environment variables inside the AWS console, and connect the AI triage model.
  * **Don’t:** Do not put credentials inside the code.

### 3. Connecting Frontend ↔ Backend
* **If the live AWS API URL is ready:**
  * **Do:** Connect the frontend’s triage service (`frontend/src/services/triageService.ts`) and booking flow to that live AWS API URL.
  * **Don’t:** Do not move the DynamoDB clinic tables into Supabase.
* **If the API URL is not ready yet:**
  * **Do:** Keep running `frontend/` with Supabase and mock triage data until the backend link is shared.

---

## Clinic Info & Demo Flow to Test
Once connected, test our main **Amazon Winter Hack** scenario:
* **Clinic:** Anaya Winter Care Clinic, Delhi
* **Doctors:** Dr. Ambuj Garg (General Medicine) & Dr. Neeraj Jain (Pulmonology)
* **Hours:** Mon–Sat, 10:30 AM – 6:00 PM IST
* **Emergency:** `112` / `108` | **Reception:** `011-0000-0000`
* **Ramesh Scenario:** Ramesh (68, Delhi, foggy morning) has fever and cough for 2 days. He books a same-day slot, then escalates when he mentions chest pain / breathing trouble.

---

## Important Rule
* **Never commit** `.env`, `.env.local`, API keys, or AWS credentials to GitHub. Share them privately in team chat or configure them directly in AWS.
