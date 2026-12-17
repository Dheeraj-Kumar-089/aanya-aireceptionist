import { expect, test } from "@playwright/test";

test("organization admins can publish a daily quote for clients", async ({ page }) => {
  const organizationId = "test-organization";
  let savedQuote: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop();
    if (table === "organizations") {
      const body = url.searchParams.has("owner_user_id") ? { id: organizationId } : { name: "Test Wellness", upi_id: null };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    if (table === "team_members" || table === "organization_clients" || table === "products" || table === "organization_wellness_content" || table === "client_attendance") {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (table === "organization_billing_settings") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily_fee_amount: 50 }) });
    if (table === "organization_metric_configs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parameters: [] }) });
    if (table === "organization_quotes" && request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    if (table === "organization_quotes" && ["POST", "PATCH"].includes(request.method())) {
      savedQuote = request.postDataJSON();
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(savedQuote) });
    }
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
  await page.getByRole("button", { name: "Daily Quote" }).click();
  await page.getByLabel("Quote title").fill("We are together");
  await page.getByLabel("Quote text").fill("Take a gentle pause and celebrate your progress.");
  await page.getByRole("button", { name: "Save daily quote" }).click();

  await expect(page.getByRole("status")).toContainText("Daily quote updated for your organization.");
  expect(savedQuote).toMatchObject({
    organization_id: organizationId,
    quote_title: "We are together",
    quote_text: "Take a gentle pause and celebrate your progress.",
  });
});
