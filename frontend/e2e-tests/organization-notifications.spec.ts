import { expect, test } from "@playwright/test";

const clientId = "notification-client-1";
const notificationId = "notification-1";
const clientName = "Alex Newclient";
const clientPhone = "9876543210";
const organizationName = "Test Organization";

test("organization staff can message a client and save individual guidance", async ({ page }) => {
  let readUpdates = 0;
  let savedGuidance: Record<string, unknown> | null = null;
  let guidanceTarget = "";
  await page.route("https://wa.me/**", route => route.fulfill({ status: 200, contentType: "text/html", body: "WhatsApp" }));
  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    if (table === "organizations") {
      const body = url.searchParams.has("owner_user_id") ? { id: "test-organization" } : { name: organizationName, upi_id: null };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    if (table === "organization_clients") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_user_id: clientId }]) });
    if (table === "team_members") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "organization_notifications" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: notificationId, recipient_user_id: "staff-user", client_user_id: clientId, client_phone: clientPhone, title: "New client joined", message: `${clientName} joined your organization.`, is_read: false, created_at: "2026-05-10T12:30:00.000Z" }]) });
    if (table === "organization_notifications" && request.method() === "PATCH") {
      readUpdates += 1;
      return route.fulfill({ status: 204, body: "" });
    }
    if (table === "profiles") {
      if (request.method() === "PATCH") {
        savedGuidance = request.postDataJSON();
        guidanceTarget = url.searchParams.get("id") ?? "";
        return route.fulfill({ status: 204, body: "" });
      }
      if (url.searchParams.get("select") === "*") return route.continue();
      const rows = [{ id: clientId, full_name: clientName, email: "alex@example.test", phone: clientPhone, height_cm: null, starting_weight_kg: null, created_at: "2026-05-10T12:00:00.000Z" }];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
    }
    if (["products", "organization_wellness_content", "health_metrics", "client_metric_trends", "client_metric_goals", "client_attendance"].includes(table ?? "")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (table === "organization_billing_settings") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily_fee_amount: 50 }) });
    if (table === "organization_metric_configs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parameters: [] }) });
    return route.continue();
  });

  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  expect(email, "Dyad test user email must be configured").toBeTruthy();
  expect(password, "Dyad test user password must be configured").toBeTruthy();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page).toHaveURL(/\/organization$/);
  const bell = page.getByRole("button", { name: "Notifications, 1 unread" });
  await expect(bell).toBeVisible();
  await bell.click();
  const notification = page.getByRole("button", { name: /New client joined Alex/ });
  await expect(notification).toBeVisible();
  await expect(notification).toContainText("New client joined");
  await expect(notification).toContainText("May 10, 2026");

  const whatsapp = page.getByRole("link", { name: "Message Alex Newclient on WhatsApp" });
  const welcomeText = `Hi ${clientName}! Welcome to ${organizationName} on livelyLife. I'm your wellness coach—let's get you started with your first checkup and routine!`;
  await expect(whatsapp).toHaveAttribute("target", "_blank");
  await expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
  await expect(whatsapp).toHaveAttribute("href", `https://wa.me/91${clientPhone}?text=${encodeURIComponent(welcomeText)}`);
  const popupPromise = page.waitForEvent("popup");
  await whatsapp.click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL(/whatsapp\.com/);
  expect(new URL(popup.url()).searchParams.get("phone")).toBe(`91${clientPhone}`);
  expect(new URL(popup.url()).searchParams.get("text")).toBe(welcomeText);
  await expect.poll(() => readUpdates).toBe(1);

  await notification.click();
  await expect(page).toHaveURL(/view=metrics/);
  await expect(page.getByRole("heading", { name: clientName })).toBeVisible();
  const guidance = page.getByLabel("Client Guidance & Recommendations");
  await guidance.fill("Take 1 scoop Whey Protein");
  await page.getByRole("button", { name: "Insert [buy] Tag" }).click();
  await expect(guidance).toHaveValue("Take 1 scoop Whey Protein [buy]");
  await page.getByRole("button", { name: `Send Client Guidance to ${clientName}` }).click();
  await expect(page.getByText(`Client guidance sent to ${clientName}.`)).toBeVisible();
  expect(guidanceTarget).toBe(`eq.${clientId}`);
  expect(savedGuidance).toEqual({ instructor_instructions: "Take 1 scoop Whey Protein [buy]" });
  expect(readUpdates).toBe(1);
});
