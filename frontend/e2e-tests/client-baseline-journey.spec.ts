import { expect, test } from "@playwright/test";

test("client sees personal guidance and buy actions without submitting physical metrics", async ({ page }) => {
  await page.route("**/rest/v1/profiles*", route => {
    if (route.request().method() !== "GET") return route.continue();
    const userId = new URL(route.request().url()).searchParams.get("id")?.replace("eq.", "") ?? "test-client";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: userId, role: "customer", full_name: "Test Client", email: "client@example.test", phone: null, height_cm: null, starting_weight_kg: null, target_weight_kg: null, organization_id: "test-organization", instructor_instructions: "Use your instructor's plan [buy]", address_line1: null, address_line2: null, city: null, state: null, postal_code: null, created_at: "2026-01-01T00:00:00.000Z" }) });
  });
  await page.route("**/rest/v1/organization_quotes*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/organization_metric_configs*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parameters: [] }) }));
  await page.route("**/rest/v1/health_metrics*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  const today = new Date().toISOString().slice(0, 10);
  await page.route("**/rest/v1/client_attendance*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ attendance_date: today, status: "present" }]) }));
  await page.route("**/rest/v1/organization_billing_settings*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily_fee_amount: 50 }) }));
  await page.route("**/rest/v1/client_metric_trends*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/client_metric_goals*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/organizations*", route => {
    const select = new URL(route.request().url()).searchParams.get("select");
    const body = select === "name,upi_id" ? { name: "Test Wellness", upi_id: "wellness@example" } : [];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route("**/rest/v1/products*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/client_orders*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));

  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  expect(email, "Dyad test user email must be configured").toBeTruthy();
  expect(password, "Dyad test user password must be configured").toBeTruthy();

  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Instructor's Guideline" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Personal Guidance & Recommendations" })).toBeVisible();
  await expect(page.getByText("Use your instructor's plan")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Attendance & Dues" })).toBeVisible();
  await expect(page.getByText("Present 1 day", { exact: true }).first()).toBeVisible();
  const payDue = page.getByRole("link", { name: /Pay Due/ });
  await expect(payDue).toBeVisible();
  await expect(payDue).toHaveAttribute("href", /upi:\/\/pay\?.*am=50\.00/);
  await expect(page.getByRole("button", { name: "Browse products & UPI checkout" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My Physical Matrix" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Log a checkup" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Checkup history" })).toHaveCount(0);
});
