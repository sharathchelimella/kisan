import { expect, test } from "@playwright/test";

test("DEMO data starts with auto-billed works, zero unbilled work, and complete Khata statement", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/jobs");
  await expect(page.getByText("5 work records")).toBeVisible();
  await expect(page.getByText("DEMO Ravi Kumar").first()).toBeVisible();
  await page.goto("/invoices");
  await expect(page.getByText("KMM-000001").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "KMM-000005", exact: true })).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/demo-invoices.png", fullPage: true });
  await page.goto("/farmers/DEMO-farmer-1");
  await expect(page.getByRole("heading", { name: "Work & Payment History" })).toBeVisible();
  await expect(page.getByText(/23,600/).first()).toBeVisible();
  await expect(page.getByText(/14,000/).first()).toBeVisible();
  await expect(page.getByText(/9,600/).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/unbilled/i);
  await page.screenshot({ path: "docs/screenshots/demo-farmer-khata.png", fullPage: true });
});
