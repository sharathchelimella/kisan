import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("Activity History remains a filtered, exportable read-only ledger", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  await page
    .locator('a[href="/activities"]')
    .filter({ hasText: "View All" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Activity History & Audit Log" }),
  ).toBeVisible();
  await expect(page.locator("table thead th")).toHaveText([
    "Activity",
    "Farmer / Asset",
    "Description / Service",
    "Date & Time",
    "Amount",
    "Status",
  ]);
  await expect(page.getByRole("link", { name: "View Details" })).toHaveCount(0);
  await expect(
    page
      .getByRole("combobox", { name: "Filter by activity type" })
      .locator("option"),
  ).toHaveText([
    "All Activity Types",
    "Work Records (Completed / Scheduled)",
    "Payments Received",
    "Farmer Registrations",
    "Machinery Fleet",
  ]);
  await expect(page.locator("table tbody tr").first()).toBeVisible();
  await page.getByRole("button", { name: "Newest First" }).click();
  await expect(
    page.getByRole("button", { name: "Oldest First" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Filter by activity type" })
    .selectOption("PAYMENT");
  await expect(page.getByText(/matching activities/)).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search activities" })
    .fill("does-not-exist");
  await expect(
    page.getByText(
      "No activities found matching your search and filter criteria.",
    ),
  ).toBeVisible();
  await expect(page.locator("table tbody td")).toHaveAttribute("colspan", "6");
  await page.getByRole("button", { name: "Reset Filters" }).click();
  await page
    .getByRole("combobox", { name: "Filter by activity type" })
    .selectOption("WORK");
  await expect(page.locator("table tbody tr").first()).toContainText("Work");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(
    /^kisan-activity-history-.*\.csv$/,
  );
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toMatch(/WORK_COMPLETED/);
  expect(csv).not.toMatch(/INVOICE_ISSUED|INVOICE_GENERATED|PAYMENT_RECEIVED/);
  await page.screenshot({
    path: testInfo.outputPath("activity-history-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Activity History & Audit Log" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("activity-history-mobile.png"),
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
