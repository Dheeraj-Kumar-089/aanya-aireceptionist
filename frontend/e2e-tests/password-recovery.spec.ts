import { expect, test } from "@playwright/test";

test("password reset request shows a neutral confirmation", async ({ page }) => {
  await page.route("**/auth/v1/recover**", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: "{}",
  }));

  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists with that email, we have sent a secure password reset link.");
});
