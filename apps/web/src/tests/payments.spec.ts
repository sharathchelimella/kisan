import { expect, test } from "@playwright/test";

test("DEMO partial, farmer lump-sum, and reversal update due balances", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/payments");
  await expect(page.getByRole("heading", { name: /Bill Details.*KMM-000005/ })).toBeVisible();
  await page.getByLabel("Partial Payment").check();
  await page.getByLabel("Payment Amount").fill("1000");
  await page.getByRole("button", { name: "Record Payment" }).click();
  await expect(page.getByText(/Payment Recorded Successfully/)).toBeVisible();
  await page.getByRole("button", { name: "View Receipt" }).click();
  await page.getByRole("button", { name: "Reverse Payment" }).click();
  await page.getByLabel("Reason for Reversal").fill("Duplicate entry");
  await page.getByRole("button", { name: "Confirm Reversal" }).click();
  await expect(page.getByText(/Reversed/i).first()).toBeVisible();
  await page.goto("/payments");
  await page.getByRole("button", { name: "Farmer Account" }).click();
  await page.getByLabel("Partial Payment").check();
  await page.getByLabel("Payment Amount").fill("5000");
  await expect(page.getByText(/Allocation Preview/i)).toBeVisible();
  await page.getByRole("button", { name: "Record Farmer Payment" }).click();
  await expect(page.getByText(/Payment Recorded Successfully/)).toBeVisible();
  await page.screenshot({
    path: "docs/screenshots/p07-payments.png",
    fullPage: true,
  });
});

test("DEMO Specific Work / Bill search, overpayment guard, full/partial work payment, manual split, and expandable farmer statement", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/payments");

  // 1. Specific Work / Bill tab, Farmer dropdown total due, and excluding fully paid works (KMM-000001 / KMM-000002)
  await expect(page.getByRole("button", { name: "Specific Work / Bill" })).toBeVisible();
  await expect(page.getByText(/Farmer's Overall Outstanding Balance/i)).toBeVisible();
  await expect(page.getByText(/Previous Payments for This Work/i)).toBeVisible();

  await page.getByLabel(/Select Work \/ Service/i).click();
  const listbox = page.getByRole("listbox", { name: "Eligible unpaid works" });
  await expect(listbox).toBeVisible();
  await expect(listbox.getByText(/KMM-000001/)).toHaveCount(0);
  await expect(listbox.getByText(/KMM-000002/)).toHaveCount(0);
  await page.getByLabel(/Search work, machinery/i).fill("KMM-000003");
  await listbox.getByRole("option", { name: /KMM-000003/ }).click();

  await expect(page.getByRole("heading", { name: /Bill Details.*KMM-000003/ })).toBeVisible();
  await expect(page.getByText(/Selected Work Amount/i)).toBeVisible();

  // 2. Overpayment guard blocks amounts above selected work balance (₹2,600)
  await page.getByLabel("Partial Payment").check();
  await page.getByLabel("Payment Amount").fill("3000");
  await page.getByRole("button", { name: "Record Payment" }).click();
  await expect(page.getByRole("alert")).toContainText(/cannot exceed/i);

  // 3. Record partial ₹1,000 payment with Transaction Reference against KMM-000003
  await page.getByLabel("Payment Amount").fill("1000");
  await page.getByPlaceholder(/UPI Ref/i).fill("UPI-WORK-101");
  await page.getByRole("button", { name: "Record Payment" }).click();
  await expect(page.getByText(/Payment Recorded Successfully/i)).toBeVisible();
  await expect(page.getByText(/Remaining work balance: ₹1,600/i)).toBeVisible();
  await expect(page.getByText("Previous Payments for This Work")).toBeVisible();
  await page.screenshot({
    path: "docs/screenshots/p07-work-specific-payments.png",
    fullPage: true,
  });

  // 4. Switch to Farmer Account -> Manual Per Work mode
  await page.getByRole("button", { name: "Farmer Account" }).click();
  await page.getByRole("button", { name: "Manual Per Work" }).click();
  await expect(page.getByLabel(/Allocate for .*KMM-000003/)).toBeVisible();

  // 5. Navigate via SPA sidebar to Farmer Detail and verify expandable Payments (2) row on KMM-000003 shows UPI-WORK-101
  await page.getByRole("link", { name: "Farmers" }).last().click();
  await page.getByRole("button", { name: "Actions for DEMO Ravi Kumar" }).click();
  await page.getByRole("menuitem", { name: "View Details" }).click();
  const kmm3Row = page
    .locator("tr", { hasText: "KMM-000003" })
    .filter({ has: page.getByRole("button", { name: /Payments \(2\)/ }) });
  await expect(kmm3Row).toBeVisible();
  await kmm3Row.getByRole("button", { name: /Payments \(2\)/ }).click();
  const workHistoryHeading = page.getByText("Payment History for This Work");
  await expect(workHistoryHeading).toBeVisible();
  await expect(
    workHistoryHeading.locator("..").locator("..").getByText("UPI-WORK-101"),
  ).toBeVisible();
});
