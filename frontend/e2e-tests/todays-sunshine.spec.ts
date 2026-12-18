import { expect, test } from "@playwright/test";

test("client sees the organization daily quote with a default welcome fallback", async ({ page }) => {
  let quotePosted = true;
  await page.route("**/rest/v1/profiles*", route => {
    if (route.request().method() !== "GET") return route.continue();
    const userId = new URL(route.request().url()).searchParams.get("id")?.replace("eq.", "") ?? "test-client";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: userId, role: "customer", full_name: "Test Client", email: "client@example.test", phone: null, height_cm: null, starting_weight_kg: null, target_weight_kg: null, organization_id: "test-organization", instructor_instructions: "", created_at: "2026-01-01T00:00:00.000Z" }) });
  });
  await page.route("**/rest/v1/organization_quotes*", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(quotePosted ? { quote_title: "We are together", quote_text: "Take a gentle pause today.", author: "Your wellness team", updated_at: "2026-06-10T12:00:00.000Z" } : []),
  }));
  await page.route("**/rest/v1/organization_metric_configs*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parameters: [] }) }));
  await page.route("**/rest/v1/client_metric_trends*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/client_metric_goals*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/health_metrics*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/client_orders*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/rest/v1/organizations*", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));

  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  expect(email, "Dyad test user email must be configured").toBeTruthy();
  expect(password, "Dyad test user password must be configured").toBeTruthy();

  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  const quoteBanner = page.getByTestId("organization-daily-quote");
  await expect(quoteBanner).toContainText("We are together");
  await expect(quoteBanner).toContainText("Take a gentle pause today.");
  await expect(quoteBanner).toContainText("Your wellness team");
  await expect(quoteBanner.locator("time")).toHaveAttribute("datetime", "2026-06-10T12:00:00.000Z");

  quotePosted = false;
  await page.reload();
  await expect(quoteBanner).toContainText("Welcome to your wellness journey");
  await expect(quoteBanner).toContainText("Small steps, taken together, can create a healthier and happier day.");
});
