import { expect, test, type Page } from "@playwright/test";

const meetingId = "meeting-test-room";
const roomSlug = "meeting-test-room";

async function signIn(page: Page) {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  expect(email, "Dyad test user email must be configured").toBeTruthy();
  expect(password, "Dyad test user password must be configured").toBeTruthy();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Login" }).click();
}

function meeting() {
  return { id: meetingId, organization_id: "organization-1", title: "Evening Wellness", room_slug: roomSlug, status: "live", waiting_room_enabled: true, is_locked: false, mute_on_entry: true };
}

async function mockDevices(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => new MediaStream() } });
  });
}

test("organization client enters the waiting room with the configured mute state", async ({ page }) => {
  let participant: Record<string, unknown> | null = null;
  await mockDevices(page);
  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    if (table === "organizations" || table === "team_members") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "live_meetings") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(meeting()) });
    if (table === "organization_clients") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "client-membership" }]) });
    if (table === "meeting_participants" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(participant ? [participant] : []) });
    if (table === "meeting_participants" && request.method() === "POST") {
      participant = { id: "participant-row", meeting_id: meetingId, user_id: "client-user", full_name: "Test Client", role: "client", admission_status: "waiting", hand_raised: false, joined_at: new Date().toISOString(), ...request.postDataJSON() };
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(participant) });
    }
    return route.continue();
  });

  await signIn(page);
  await page.goto(`/meeting/${roomSlug}`);
  await expect(page.getByRole("heading", { name: "Evening Wellness" })).toBeVisible();
  await expect(page.getByText("Check your devices before joining")).toBeVisible();
  await expect(page.getByText(/Your microphone will start muted/)).toBeVisible();
  await page.getByRole("button", { name: "Join Session" }).click();
  await expect(page.getByRole("heading", { name: "You’re in the waiting room" })).toBeVisible();
  expect(participant).toMatchObject({ meeting_id: meetingId, role: "client", admission_status: "waiting" });
});

test("organization host can admit a participant from the waiting queue", async ({ page }) => {
  const waitingClient = { id: "waiting-participant", meeting_id: meetingId, user_id: "client-2", full_name: "Taylor Client", role: "client", admission_status: "waiting", hand_raised: false, joined_at: "2026-04-18T10:00:00.000Z" };
  const participants: Record<string, unknown>[] = [waitingClient];
  await mockDevices(page);
  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    if (table === "organizations") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "organization-1" }) });
    if (table === "live_meetings" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(meeting()) });
    if (table === "organization_clients" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "meeting_participants" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(participants) });
    if (table === "meeting_participants" && request.method() === "PATCH") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const { admission_status } = request.postDataJSON();
      const row = participants.find(item => item.id === id);
      if (row) row.admission_status = admission_status;
      return route.fulfill({ status: 204, body: "" });
    }
    if (table === "team_members") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ organization_id: "organization-1", role: "Instructors/Coaches", roles: ["Instructors/Coaches"] }]) });
    return route.continue();
  });

  await signIn(page);
  await page.goto(`/meeting/${roomSlug}`);
  await expect(page.getByRole("heading", { name: "Host Controls & Waiting Room" })).toBeVisible();
  await expect(page.getByText("Taylor Client", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Admit", exact: true }).click();
  await expect(page.getByText("No one is waiting to join.")).toBeVisible();
  expect(waitingClient.admission_status).toBe("admitted");
});
