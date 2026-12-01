import { expect, test } from "@playwright/test";

test("farmer work history filters, expands and targets a specific service payment", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/farmers/DEMO-farmer-1");
  await expect(
    page.getByRole("heading", { name: "Work & Payment History" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Profile" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Print Statement" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Lifetime account totals")).toContainText(
    "23,600",
  );
  await expect(page.getByLabel("Lifetime account totals")).toContainText(
    "14,000",
  );
  await expect(page.getByLabel("Lifetime account totals")).toContainText(
    "9,600",
  );
  await expect(page.locator("article")).toHaveCount(5);
  const acreCard = page.getByTestId("farmer-work-card").filter({ has: page.getByRole("heading", { name: "Tractor + Disc Harrow" }) });
  await expect(
    page.locator("article").getByText("Machinery", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("article").getByText("Village / Location"),
  ).toHaveCount(0);
  await expect(page.locator("article").getByText("Work Location")).toHaveCount(
    0,
  );
  await expect(acreCard.getByRole("button", { expanded: false })).toBeVisible();
  await expect(acreCard.getByRole("progressbar")).toBeVisible();
  await expect(acreCard.getByRole("progressbar")).toHaveCount(1);
  await expect(acreCard.getByText("Total Acres")).toHaveCount(1);
  await expect(acreCard.getByText("Rate per Acre")).toHaveCount(1);
  await expect(acreCard).toContainText("2 Acres × ₹1,500/Acre");
  const tripCard = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Tractor + Trailer" }) });
  await expect(tripCard.getByText("Total Trips")).toBeVisible();
  await expect(tripCard.getByText("Rate per Trip")).toBeVisible();
  await expect(tripCard).toContainText("3 Trips × ₹2,000/Trip");
  await page.screenshot({
    path: testInfo.outputPath("farmer-work-history-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await acreCard.getByRole("button", { expanded: false }).click();
  await expect(acreCard.getByRole("button", { expanded: true })).toBeVisible();
  await expect(acreCard.getByText("Actual Operating Hours")).toBeVisible();
  await expect(acreCard.getByText("2 hours")).toBeVisible();
  await expect(acreCard.getByText("Total Paid:")).toHaveCount(0);
  const partialCard = page.getByTestId("farmer-work-card").filter({ has: page.getByRole("heading", { name: "Tractor + Cultivator" }) });
  await partialCard.getByRole("button", { expanded: false }).click();
  await expect(acreCard.getByRole("button", { expanded: true })).toBeVisible();
  await expect(partialCard.getByRole("button", { expanded: true })).toBeVisible();
  await expect(partialCard.getByRole("table")).toBeVisible();
  await expect(partialCard.getByRole("columnheader", { name: "Allocated Amount" })).toBeVisible();
  await expect(partialCard.getByRole("link", { name: "View Invoice" })).toHaveAttribute("href", /\/invoices\/DEMO-invoice-3/);
  const exactPayment = acreCard.getByRole("link", { name: "Collect Payment" });
  await expect(exactPayment).toHaveAttribute(
    "href",
    /farmerId=DEMO-farmer-1&invoiceId=DEMO-invoice-5&lineId=DEMO-line-5/,
  );
  await page.screenshot({
    path: testInfo.outputPath("farmer-work-history-expanded.png"),
    fullPage: true,
    animations: "disabled",
  });
  await exactPayment.click();
  await expect(page).toHaveURL(
    /\/payments\?farmerId=DEMO-farmer-1&invoiceId=DEMO-invoice-5&lineId=DEMO-line-5/,
  );
  await expect(
    page.getByRole("button", { name: /Disc Harrow.*KMM-000005/ }),
  ).toBeVisible();
  await page.goto("/farmers/DEMO-farmer-1");
  await expect(
    page.getByRole("heading", { name: "Work & Payment History" }),
  ).toBeVisible();

  await page.getByLabel("Filter by work year").fill("2025");
  await expect(page.locator("article")).toHaveCount(0);
  await expect(
    page.getByText("No work records match these filters."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear Filters" }).last().click();
  await page.getByLabel("Filter by work year").fill("2026");
  await page
    .getByLabel("Filter by work type")
    .selectOption({ label: "Tractor + Cultivator" });
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByLabel("Filter by payment status").selectOption("PARTIAL");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.getByText(/Showing 1 of 5 work records/)).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("farmer-work-history-filtered.png"),
    fullPage: true,
    animations: "disabled",
  });
  await expect(page.getByLabel("Lifetime account totals")).toContainText(
    "23,600",
  );
  await page.getByLabel("Sort work records").selectOption("oldest");
  await page.getByRole("button", { name: "Clear Filters" }).first().click();
  await expect(page.locator("article")).toHaveCount(5);

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/farmers/DEMO-farmer-1");
  await expect(
    page.getByRole("heading", { name: "Work & Payment History" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("farmer-work-history-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(2);
});
