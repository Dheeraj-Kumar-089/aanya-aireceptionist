import { expect, test } from "@playwright/test";

test("organization admins set daily fees and mark client attendance", async ({ page }) => {
  const organizationId = "test-organization";
  const clientId = "attendance-client";
  let savedFee: Record<string, unknown> | null = null;
  let savedAttendance: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    if (table === "organizations") {
      const result = url.searchParams.has("owner_user_id") ? { id: organizationId } : { name: "Test Wellness", upi_id: "wellness@example" };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
    }
    if (table === "organization_clients") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ client_user_id: clientId }]) });
    if (table === "team_members") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "organization_billing_settings" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily_fee_amount: 50 }) });
    if (table === "organization_billing_settings" && request.method() === "POST") {
      savedFee = request.postDataJSON();
      return route.fulfill({ status: 204, body: "" });
    }
    if (table === "client_attendance" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "client_attendance" && request.method() === "POST") {
      savedAttendance = request.postDataJSON();
      return route.fulfill({ status: 204, body: "" });
    }
    if (table === "profiles") {
      if (url.searchParams.get("select") === "*") return route.continue();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: clientId, full_name: "Alex Client", email: "alex@example.test", phone: "9876543210", height_cm: null, starting_weight_kg: null, created_at: "2026-01-01T00:00:00.000Z" }]) });
    }
    if (["products", "organization_wellness_content", "health_metrics", "client_metric_trends", "client_metric_goals"].includes(table ?? "")) return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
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

  await expect(page.getByText("Alex Client", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark Alex Client present" }).click();
  await expect(page.getByText("present", { exact: true })).toBeVisible();
  expect(savedAttendance).toMatchObject({ organization_id: organizationId, client_id: clientId, status: "present" });

  await page.getByRole("button", { name: "Billing & Fees" }).click();
  await page.getByLabel("Daily fee per present client").fill("75");
  await page.getByRole("button", { name: "Save daily fee" }).click();
  await expect(page.getByRole("status")).toContainText("Daily client fee saved.");
  expect(savedFee).toMatchObject({ organization_id: organizationId, daily_fee_amount: 75 });
});
