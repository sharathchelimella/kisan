import { expect, test } from "@playwright/test";

test("selected farmer hides landing filters and Back preserves them with a discard prompt", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/payments");
  await page
    .getByRole("combobox", { name: "Filter by village" })
    .selectOption("Madhapur");
  await page.getByRole("searchbox", { name: /Search farmer/ }).fill("Ravi");
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Ravi Kumar" })
    .getByRole("link", { name: "Collect Payment" })
    .click();
  await expect(
    page.getByRole("heading", { name: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Filter by village" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Filter farmers by balance" }),
  ).toHaveCount(0);
  const back = page.getByRole("link", { name: /Back to Outstanding Farmers/ });
  await expect(back).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Disc Harrow" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("1000");
  page.once("dialog", (dialog) => dialog.dismiss());
  await back.click();
  await expect(
    page.getByRole("heading", { name: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "DEMO Disc Harrow" })
      .getByRole("textbox", { name: /Enter amount/ }),
  ).toHaveValue("1000");
  page.once("dialog", (dialog) => dialog.accept());
  await back.click();
  await expect(
    page.getByRole("heading", { name: "Outstanding Farmers" }),
  ).toBeVisible();
  await expect(
    page.getByRole("searchbox", { name: /Search farmer/ }),
  ).toHaveValue("Ravi");
  await expect(
    page.getByRole("combobox", { name: "Filter by village" }),
  ).toHaveValue("Madhapur");
});

test("Payments landing filters current balances and Dashboard links open it", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("link", { name: /Pending Amount/ }),
  ).toHaveAttribute("href", "/payments");
  await expect(
    page
      .getByRole("region", { name: "Outstanding Payments" })
      .getByRole("link", { name: "View All" }),
  ).toHaveAttribute("href", "/payments");
  await page.getByRole("link", { name: /Pending Amount/ }).click();
  await expect(page).toHaveURL(/\/payments$/);
  await expect(
    page.getByRole("heading", { name: "Outstanding Farmers" }),
  ).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Ravi Kumar" }),
  ).toContainText("₹9,600");
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Lakshmi Devi" }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("combobox", { name: "Filter by village" })
      .locator("option", { hasText: "Narsapur" }),
  ).toHaveCount(1);
  await page
    .getByRole("combobox", { name: "Filter farmers by balance" })
    .selectOption("SETTLED");
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Lakshmi Devi" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("payments-overview-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Outstanding Farmers" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("payments-overview-mobile.png"),
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.goto("/payments/outstanding-balances");
  await expect(page).toHaveURL(/\/payments$/);
});

test("DEMO Payments overview opens work-wise collection and records one manually allocated receipt", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/payments");
  await expect(
    page.getByRole("heading", { name: "Payments", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Manage outstanding balances and collect farmer payments."),
  ).toBeVisible();
  await expect(page.getByText("Total Outstanding")).toBeVisible();
  await expect(page.getByText("Farmers with Dues")).toBeVisible();
  await expect(page.getByText("Unpaid Works")).toBeVisible();
  await expect(page.getByText("Partially Paid Works")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Outstanding Farmers" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Filter farmers by balance" }),
  ).toHaveValue("OUTSTANDING");
  await expect(
    page.getByRole("heading", { name: "Outstanding Works" }),
  ).toHaveCount(0);
  await expect(page.getByText("Total Payment")).toHaveCount(0);
  await expect(
    page.getByText(/Specific Work \/ Bill|Auto Allocate|Pay All Outstanding/),
  ).toHaveCount(0);

  await page.getByRole("searchbox", { name: /Search farmer/ }).fill("Madhapur");
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: /Search farmer/ })
    .fill("9876543210");
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Ravi Kumar" })
    .getByRole("link", { name: "Collect Payment" })
    .click();
  await expect(
    page.getByRole("heading", { name: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.getByText("₹9,600").first()).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(4);
  await expect(page.getByText(/KMM-0000|DEMO-work-/)).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Disc Harrow" }),
  ).toContainText("2 Acres");
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Trolley" }),
  ).toContainText("3 Trips");

  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Disc Harrow" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("3001");
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "DEMO Disc Harrow" })
      .getByText(/cannot exceed/i),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Disc Harrow" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("1000");
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Trolley" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("2000");
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Cultivator" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("500");
  await expect(page.getByText("₹3,500").first()).toBeVisible();
  await expect(page.getByText("₹6,100")).toBeVisible();
  await page.getByLabel("Payment Method").selectOption("UPI");
  await page.getByLabel(/Transaction Reference/).fill("UPI-MULTI-3500");
  await page.screenshot({
    path: testInfo.outputPath("payments-desktop.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Record Payment — ₹3,500" }).click();
  const confirmation = page.getByRole("dialog", { name: "Confirm Payment" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole("listitem")).toHaveCount(3);
  await expect(confirmation).toContainText("₹6,100");
  await confirmation.getByRole("button", { name: "Confirm ₹3,500" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "payment recorded successfully" }),
  ).toBeVisible();
  await expect(page.getByText("₹6,100").first()).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Enter amount/ }).first(),
  ).toHaveValue("");
  await page.getByRole("button", { name: "View Receipt" }).click();
  await expect(page).toHaveURL(/\/payments\/DEMO-/);
  await expect(
    page.getByRole("heading", { name: "Allocated Bills" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "View Invoice" })).toHaveCount(3);
});

test("mobile Payments shows compact work cards and follows a farmer deep link", async ({
  page,
}, testInfo) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    "/payments?farmerId=DEMO-farmer-1&invoiceId=DEMO-invoice-5&lineId=DEMO-line-5",
  );
  await expect(
    page.getByRole("heading", { name: "DEMO Ravi Kumar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Outstanding Works" }),
  ).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(page.getByText(/KMM-0000|DEMO-work-/)).toHaveCount(0);
  await page
    .getByRole("article")
    .filter({ hasText: "DEMO Disc Harrow" })
    .getByRole("textbox", { name: /Enter amount/ })
    .fill("1000");
  await expect(
    page.getByRole("button", { name: "Record Payment — ₹1,000" }),
  ).toBeDisabled();
  await expect(page.getByText("Choose a payment method.")).toBeVisible();
  await page.getByLabel("Payment Method").selectOption("CASH");
  await expect(page.getByText("Choose a payment method.")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Record Payment — ₹1,000" }),
  ).toBeEnabled();
  await page.screenshot({
    path: testInfo.outputPath("payments-mobile.png"),
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test("new hourly work keeps its recorded duration and rate in Payments", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/jobs/new");
  await page.getByRole("button", { name: /Next: Choose Machinery/i }).click();
  await page.getByRole("button", { name: "Tractor + Rotavator" }).click();
  await page.getByRole("button", { name: /Next: Work Details/i }).click();
  await page.getByRole("button", { name: "Hours", exact: true }).click();
  await page.getByLabel("Start Time Hour").selectOption("09");
  await page.getByLabel("Start Time Minute").selectOption("00");
  await page.getByLabel("End Time Hour").selectOption("12");
  await page.getByLabel("End Time Minute").selectOption("30");
  await page.getByRole("button", { name: "End Time PM", exact: true }).click();
  await page.getByRole("button", { name: /Next: Review/i }).click();
  await page.getByRole("button", { name: /Confirm & Save Work/i }).click();
  await page.getByRole("link", { name: "Collect Payment" }).click();
  const hourlyRow = page
    .getByRole("row")
    .filter({ hasText: "Tractor + Rotavator" });
  await expect(hourlyRow).toContainText("3 Hours 30 Minutes");
  await expect(hourlyRow).toContainText("Rate per Hour: ₹800");
  await expect(hourlyRow).toContainText("₹2,800");
});

test("settled work leaves the outstanding list and reversal restores its balance", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/payments?farmerId=DEMO-farmer-1");
  const harrow = page.getByRole("row").filter({ hasText: "DEMO Disc Harrow" });
  await harrow.getByRole("textbox", { name: /Enter amount/ }).fill("3000");
  await page.getByLabel("Payment Method").selectOption("CASH");
  await page.getByRole("button", { name: "Record Payment — ₹3,000" }).click();
  await page
    .getByRole("dialog", { name: "Confirm Payment" })
    .getByRole("button", { name: "Confirm ₹3,000" })
    .click();
  await expect(harrow).toHaveCount(0);
  await expect(page.getByText("₹6,600").first()).toBeVisible();
  await page.getByRole("button", { name: "View Receipt" }).click();
  await page.getByRole("button", { name: "Reverse Payment" }).click();
  await page.getByLabel("Reason for Reversal").fill("Incorrect cash entry");
  await page.getByRole("button", { name: "Confirm Reversal" }).click();
  await expect(page.getByText(/Reversed/i).first()).toBeVisible();
  await page
    .getByRole("link", { name: "Payments", exact: true })
    .last()
    .click();
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO Ravi Kumar" })
    .getByRole("link", { name: "Collect Payment" })
    .click();
  await expect(
    page.getByRole("row").filter({ hasText: "DEMO Disc Harrow" }),
  ).toBeVisible();
  await expect(page.getByText("₹9,600").first()).toBeVisible();
});
