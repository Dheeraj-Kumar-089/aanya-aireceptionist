import { expect, test } from "@playwright/test";

test("client signup rejects an organization code before creating an account", async ({ page }) => {
  let signupRequests = 0;
  let organizationQueries = 0;
  let verificationRequest: Record<string, string> | null = null;
  await page.route("**/rest/v1/rpc/verify_join_permission_code", route => {
    verificationRequest = route.request().postDataJSON() as Record<string, string>;
    return route.fulfill({ status: 200, contentType: "application/json", body: "false" });
  });
  await page.route("**/rest/v1/organizations*", route => {
    organizationQueries += 1;
    return route.continue();
  });
  await page.route("**/auth/v1/signup**", route => {
    signupRequests += 1;
    return route.continue();
  });

  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your client account" })).toBeVisible();
  await expect(page.getByText("Enter the Join Permission Code provided by livelyLife to unlock access to wellness organizations and the livelyLife Global Community.")).toBeVisible();
  await expect(page.getByLabel("Join Permission Code")).toBeVisible();
  await page.getByLabel("Join Permission Code").fill("LIVELY-ORG-1001");
  await page.getByLabel("Full name").fill("Taylor Example");
  await page.getByLabel("Phone").fill("5550101234");
  await page.getByLabel("Email").fill("taylor@example.test");
  await page.getByLabel("Password").fill("ExamplePassword123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toContainText("invalid or inactive");
  expect(verificationRequest).toEqual({ p_code: "LIVELY-ORG-1001", p_expected_type: "client" });
  expect(signupRequests).toBe(0);
  expect(organizationQueries).toBe(0);
});

test("organization signup verifies an organization code before creating an account", async ({ page }) => {
  let signupRequests = 0;
  let verificationRequest: Record<string, string> | null = null;
  await page.route("**/rest/v1/rpc/verify_join_permission_code", route => {
    verificationRequest = route.request().postDataJSON() as Record<string, string>;
    return route.fulfill({ status: 200, contentType: "application/json", body: "false" });
  });
  await page.route("**/auth/v1/signup**", route => {
    signupRequests += 1;
    return route.continue();
  });

  await page.goto("/organization/register");
  await page.getByLabel("Organization name").fill("Example Wellness Club");
  await page.getByLabel("Area / Locality").fill("Central");
  await page.getByLabel("District").fill("North District");
  await page.getByLabel("Description").fill("A test organization.");
  await page.getByLabel("Organization phone").fill("5550101250");
  await page.getByLabel("Founder / Master Admin name").fill("Morgan Founder");
  await page.getByLabel("LivelyLife verification ID").fill("LIVELY-ORG-1001");
  await page.getByLabel("Account email").fill("founder@example.test");
  await page.getByLabel("Password").fill("ExamplePassword123");
  await page.getByRole("button", { name: "Submit organization application" }).click();

  await expect(page.getByRole("alert")).toContainText("invalid, inactive, or already used");
  expect(verificationRequest).toEqual({ p_code: "LIVELY-ORG-1001", p_expected_type: "organization" });
  expect(signupRequests).toBe(0);
});

test("organization selection sends unauthenticated visitors to login", async ({ page }) => {
  await page.goto("/select-organization");
  await expect(page).toHaveURL(/\/login$/);
});

test("authenticated unassigned clients can choose community or browse organizations", async ({ page }) => {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  expect(email, "Dyad test user email must be configured").toBeTruthy();
  expect(password, "Dyad test user password must be configured").toBeTruthy();

  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page).toHaveURL(/\/select-organization$/);
  await expect(page.getByRole("button", { name: /Browse & Join a Wellness Organization/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Explore the livelyLife Global Community/ })).toBeVisible();
  await page.getByRole("button", { name: /Browse & Join a Wellness Organization/ }).click();
  await expect(page.getByRole("heading", { name: "Choose an approved organization" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to options" })).toBeVisible();
  await page.getByRole("button", { name: "Back to options" }).click();
  await page.getByRole("button", { name: /Explore the livelyLife Global Community/ }).click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByRole("heading", { name: "Global Community Feed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today's Sunshine" })).toBeVisible();
});
