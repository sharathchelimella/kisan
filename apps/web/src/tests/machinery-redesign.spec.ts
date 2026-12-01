import { expect, test } from "@playwright/test";

test("equipment inventory and asset analytics stay compact and linked", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/machinery");
  await expect(
    page.getByRole("heading", { name: "Machinery & Tools" }),
  ).toBeVisible();
  await expect(
    page
      .getByLabel("Equipment inventory summary")
      .getByText("6", { exact: true }),
  ).toHaveCount(2);
  await expect(page.getByText("Average Utilization")).toHaveCount(0);
  await expect(page.getByRole("option", { name: "Archived" })).toHaveCount(1);
  const tractor = page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "DEMO Tractor" }) });
  await expect(tractor.getByText("₹23,600")).toBeVisible();
  await expect(tractor.getByRole("button", { name: "View" })).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("machinery-inventory-desktop.png"),
    fullPage: true,
  });
  await tractor.click();
  await page.getByLabel("Reporting period").selectOption("all");
  await expect(
    page.getByRole("tabpanel").getByText("₹23,600").first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Attached Tools" }).click();
  await page
    .getByRole("tabpanel")
    .getByRole("button", { name: /DEMO Rotavator/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "DEMO Rotavator" }).last(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Associated Tractors" }).click();
  await expect(
    page.getByRole("tabpanel").getByRole("button", { name: /DEMO Tractor/ }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Work History" }).click();
  await expect(
    page.getByRole("columnheader", { name: "Farmer" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tabpanel").locator("a[href^='/jobs/']").first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Configure Available Hours" }).click();
  await expect(page.getByLabel(/Available hours/)).toBeVisible();
  await page.getByLabel("Reporting period").selectOption("lastYear");
  await expect(
    page.getByRole("tabpanel").getByText("₹0").first(),
  ).toBeVisible();
  await page.getByLabel("Status filter").selectOption("archived");
  await expect(page.getByText("No equipment in this view.")).toBeVisible();
  await page.getByLabel("Status filter").selectOption("all");
  await tractor.locator("summary", { hasText: "" }).click();
  await expect(
    tractor.getByRole("button", { name: "Edit Equipment" }),
  ).toBeVisible();
  await expect(tractor.getByRole("button", { name: "Archive" })).toBeVisible();
  await tractor.getByRole("button", { name: "Edit Equipment" }).click();
  await expect(page.getByRole("dialog", { name: "Edit Equipment" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await tractor.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("dialog", { name: "Archive Equipment" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await page.screenshot({
    path: testInfo.outputPath("machinery-desktop.png"),
    fullPage: true,
  });
});

test("mobile equipment opens a detail panel and registration stays available", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/machinery");
  await expect(
    page.getByRole("heading", { name: "Machinery & Tools" }),
  ).toBeVisible();
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "DEMO Trolley" }) })
    .click();
  await expect(
    page.getByRole("button", { name: "Close equipment details" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tabpanel").getByText("Transport Trips"),
  ).toBeVisible();
  await expect(
    page.getByRole("tabpanel").getByText("Service-Acres Worked"),
  ).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("machinery-mobile-detail.png") });
  const reportingPeriod = page.getByLabel("Reporting period");
  await reportingPeriod.focus();
  await reportingPeriod.selectOption("all");
  await expect(reportingPeriod).toBeFocused();
  await page.getByRole("button", { name: "Close equipment details" }).focus();
  await expect(page.getByRole("button", { name: "Close equipment details" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("dialog", { name: "DEMO Trolley analytics" })).toContainText("Equipment Usage Trend");
  expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Close equipment details" })).not.toBeVisible();
  await expect(page.getByRole("article").filter({ has: page.getByRole("heading", { name: "DEMO Trolley" }) })).toBeFocused();
  await page.getByRole("button", { name: "Add Equipment" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("machinery-mobile.png"),
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
