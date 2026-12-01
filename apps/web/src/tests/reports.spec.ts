import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("DEMO reports reconcile business, fleet and collection views with exports", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics" }),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(5);
  await expect(
    page.getByRole("heading", { name: "Business Growth Trend" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Service Performance" }),
  ).toBeVisible();
  await expect(page.getByText(/23,600/).first()).toBeVisible();
  await expect(
    page
      .getByRole("combobox", { name: "Service metric" })
      .locator("option", { hasText: "Billable Hours" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Advanced Filters/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Advanced Filters" }),
  ).toBeVisible();
  await page.getByRole("dialog").getByLabel("Village").selectOption("Madhapur");
  await page.getByRole("button", { name: "Show Report" }).click();
  await expect(
    page.getByRole("button", { name: /village: Madhapur/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await page.waitForTimeout(900);
  await page.screenshot({
    path: "output/screenshots/reports-business-desktop.png",
    fullPage: true,
  });

  await page.getByRole("tab", { name: /Fleet Analysis/ }).click();
  await expect(
    page.getByRole("heading", { name: "Fleet Comparison" }),
  ).toBeVisible();
  await expect(page.getByText("DEMO Tractor").first()).toBeVisible();
  await expect(page.getByText(/23,600/).first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Equipment Trend Comparison" }),
  ).toBeVisible();
  await page.screenshot({
    path: "output/screenshots/reports-fleet-desktop.png",
    fullPage: true,
  });

  await page.getByRole("tab", { name: /Collection Analysis/ }).click();
  await expect(
    page.getByRole("heading", { name: "Collection Performance" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Outstanding Balance Age" }),
  ).toBeVisible();
  await expect(page.locator(".recharts-pie-sector")).toHaveCount(2);
  await page.screenshot({
    path: "output/screenshots/reports-collection-desktop.png",
    fullPage: true,
  });
  for (const format of ["CSV", "Excel", "PDF"]) {
    await page.getByRole("button", { name: /Export Report/ }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: format, exact: true }).click();
    const download = await downloadPromise;
    const bytes = await readFile(await download.path());
    expect(bytes.length).toBeGreaterThan(100);
    if (format === "PDF") expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
    if (format === "Excel") expect(bytes.subarray(0, 2).toString()).toBe("PK");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics" }),
  ).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({
    path: "output/screenshots/reports-business-mobile.png",
    fullPage: true,
  });
  await page.getByRole("tab", { name: /Fleet Analysis/ }).click();
  await page.screenshot({
    path: "output/screenshots/reports-fleet-mobile.png",
    fullPage: true,
  });
  await page.getByRole("tab", { name: /Collection Analysis/ }).click();
  await expect(page.locator(".recharts-pie-sector")).toHaveCount(2);
  await page.screenshot({
    path: "output/screenshots/reports-collection-mobile.png",
    fullPage: true,
  });
});
