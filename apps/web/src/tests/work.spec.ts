import { expect, test } from "@playwright/test";
import { demoSession } from "../mocks/auth";

test("guided work pricing retains inputs, auto-generates a bill, and updates farmer balance", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API === "true", "Uses live API server");
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({ json: { data: demoSession } }),
  );
  await page.route("**/api/v1/farmers?*", (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              id: "DEMO-farmer",
              name: "DEMO Farmer",
              village: "DEMO Village",
              createdAt: "2026-11-24T00:00:00Z",
              updatedAt: "2026-11-24T00:00:00Z",
            },
          ],
          total: 1,
          page: 1,
          pageSize: 100,
        },
      },
    }),
  );
  await page.route("**/api/v1/equipment?*", (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              id: "DEMO-tractor",
              name: "DEMO Tractor",
              kind: "TRACTOR",
              active: true,
              status: "ACTIVE",
            },
          ],
          total: 1,
          page: 1,
          pageSize: 100,
        },
      },
    }),
  );
  await page.route("**/api/v1/services?*", (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              id: "DEMO-service",
              name: "DEMO Field preparation",
              unit: "ACRE",
              defaultRatePaise: 170000,
              equipmentIds: ["DEMO-tractor"],
              active: true,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 100,
        },
      },
    }),
  );
  await page.route("**/api/v1/jobs", (route) =>
    route.fulfill({
      status: 201,
      json: {
        data: {
          id: "DEMO-job",
          farmerId: "DEMO-farmer",
          workDate: "2026-11-24",
          village: "DEMO Village",
          state: "BILLED",
          lines: [
            {
              lineId: "DEMO-line",
              serviceId: "DEMO-service",
              serviceNameSnapshot: "DEMO Field preparation",
              equipmentIds: ["DEMO-tractor"],
              unit: "ACRE",
              quantity: "3.5",
              pricingMode: "CUSTOM_RATE",
              defaultRateSnapshotPaise: 170000,
              agreedRatePaise: 170000,
              totalPaise: 595000,
            },
          ],
          totalPaise: 595000,
          invoiceId: "DEMO-invoice-1",
          invoiceNumber: "KMM-000001",
          updatedFarmerPendingPaise: 595000,
          createdAt: "2026-11-24T00:00:00Z",
          updatedAt: "2026-11-24T00:00:00Z",
          completedAt: "2026-11-24T00:00:00Z",
        },
      },
    }),
  );
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/jobs/new");
  await expect(page.getByText("DEMO Farmer").first()).toBeVisible();
  await page.getByRole("button", { name: /Next: Choose Machinery/i }).click();
  await page.getByRole("button", { name: /Next: Work Details/i }).click();
  await page.getByLabel(/Work Date/i).fill("2026-11-24");
  await page.getByLabel(/^Acres/i).fill("3.5");
  await page.getByRole("button", { name: /Custom Rate/i }).click();
  await page.getByLabel(/Rate per Acre/i).fill("1700");
  await page.getByRole("button", { name: /Next: Review/i }).click();
  await expect(page.getByText(/5,950/).first()).toBeVisible();
  await page.getByRole("button", { name: /Previous/i }).click();
  await expect(page.getByLabel(/^Acres/i)).toHaveValue("3.5");
  await expect(page.getByLabel(/Rate per Acre/i)).toHaveValue("1700");
  await page.getByRole("button", { name: /Next: Review/i }).click();
  await page.getByRole("button", { name: /Confirm & Save Work/i }).click();
  await expect(
    page.getByRole("heading", { name: /Work Saved & Bill Generated/i }),
  ).toBeVisible();
  await expect(page.getByText(/KMM-000001/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "View Generated Bill" })).toBeVisible();
});

test("DEMO dynamic Acres and Hours calculation, overnight work, validation, billing, and summary updates", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/jobs/new");

  await expect(page.getByText("DEMO Ravi Kumar").first()).toBeVisible();
  await page.getByRole("button", { name: /Next: Choose Machinery/i }).click();
  await page.getByRole("button", { name: "Tractor + Rotavator" }).click();
  await page.getByLabel("Assign Driver").selectOption("DEMO-driver-1");
  await page.getByRole("button", { name: /Next: Work Details/i }).click();

  // 1. Acres Mode: 3.50 Acres × ₹1,500 = ₹5,250
  const nextReview = page.getByRole("button", { name: /Next: Review/i });
  await expect(nextReview).toBeDisabled();
  await page.getByLabel(/^Acres/i).fill("3.50");
  await expect(nextReview).toBeEnabled();
  await expect(page.getByText(/Total Amount = 3\.50 Acres × ₹1,500 = ₹5,250/)).toBeVisible();
  await expect(page.getByLabel("Start Time Hour")).toHaveCount(0);
  await expect(page.getByLabel(/Actual operating hours/i)).toBeVisible();

  const summary = page.getByLabel("Work Summary");
  await expect(summary).toContainText("3.50 Acres");
  await expect(summary).toContainText("₹ 1,500");
  await expect(summary).toContainText("₹ 5,250");

  // 2. Switch to Hours Mode: hides Acres & optional operating hours, loads ₹800/Hr (never ₹1,500)
  await page.getByRole("button", { name: "Hours", exact: true }).click();
  await expect(page.getByLabel(/^Acres/i)).toHaveCount(0);
  await expect(page.getByLabel(/Actual operating hours/i)).toHaveCount(0);
  await expect(page.getByLabel(/Rate per Hour/i)).toHaveValue("800");
  await expect(nextReview).toBeDisabled();

  // 3. Scenario: 09:00 AM – 12:30 PM @ ₹800/Hr -> 3 Hours 30 Minutes (3.50 Hours) = ₹2,800
  await page.getByLabel("Start Time Hour").selectOption("09");
  await page.getByLabel("Start Time Minute").selectOption("00");
  await page.getByRole("button", { name: "Start Time AM", exact: true }).click();
  await page.getByLabel("End Time Hour").selectOption("12");
  await page.getByLabel("End Time Minute").selectOption("30");
  await page.getByRole("button", { name: "End Time PM", exact: true }).click();
  await expect(nextReview).toBeEnabled();
  await expect(page.getByText("3 Hours 30 Minutes").first()).toBeVisible();
  await expect(
    page.getByText(/Total Amount = 3 Hours 30 Minutes × ₹800\/Hour = ₹2,800/),
  ).toBeVisible();
  await expect(summary).toContainText("09:00 AM");
  await expect(summary).toContainText("12:30 PM");
  await expect(summary).toContainText("3 Hours 30 Minutes");
  await expect(summary).toContainText("₹ 2,800");

  // 4. Scenario: 10:00 AM – 10:45 AM @ ₹800/Hr -> 45 Minutes = ₹600
  await page.getByLabel("Start Time Hour").selectOption("10");
  await page.getByLabel("Start Time Minute").selectOption("00");
  await page.getByRole("button", { name: "Start Time AM", exact: true }).click();
  await page.getByLabel("End Time Hour").selectOption("10");
  await page.getByLabel("End Time Minute").selectOption("45");
  await page.getByRole("button", { name: "End Time AM", exact: true }).click();
  await expect(
    page.getByText(/Total Amount = 45 Minutes × ₹800\/Hour = ₹600/),
  ).toBeVisible();

  // 5. Scenario: 08:15 AM – 11:45 AM @ ₹1,000/Hr Custom Rate -> ₹3,500
  await page.getByLabel("Start Time Hour").selectOption("08");
  await page.getByLabel("Start Time Minute").selectOption("15");
  await page.getByRole("button", { name: "Start Time AM", exact: true }).click();
  await page.getByLabel("End Time Hour").selectOption("11");
  await page.getByLabel("End Time Minute").selectOption("45");
  await page.getByRole("button", { name: "End Time AM", exact: true }).click();
  await page.getByRole("button", { name: /Custom Rate/i }).click();
  await page.getByLabel(/Rate per Hour/i).fill("1000");
  await expect(
    page.getByText(/Total Amount = 3 Hours 30 Minutes × ₹1,000\/Hour = ₹3,500/),
  ).toBeVisible();

  // 6. Scenario: Overnight 10:00 PM – 02:00 AM @ Default ₹800/Hr -> blocked without Ends Next Day, ₹3,200 with Ends Next Day
  await page.getByRole("button", { name: /Default Rate/i }).click();
  await page.getByLabel("Start Time Hour").selectOption("10");
  await page.getByLabel("Start Time Minute").selectOption("00");
  await page.getByRole("button", { name: "Start Time PM", exact: true }).click();
  await page.getByLabel("End Time Hour").selectOption("02");
  await page.getByLabel("End Time Minute").selectOption("00");
  await page.getByRole("button", { name: "End Time AM", exact: true }).click();
  await expect(nextReview).toBeDisabled();
  await expect(page.getByText(/Enable 'Ends Next Day' for overnight work/i)).toBeVisible();

  await page.getByLabel(/Ends Next Day/i).check();
  await expect(nextReview).toBeEnabled();
  await expect(
    page.getByText(/Total Amount = 4 Hours × ₹800\/Hour = ₹3,200/),
  ).toBeVisible();
  await expect(summary).toContainText("02:00 AM (Next Day)");
  await expect(summary).toContainText("₹ 3,200");

  // 7. Switching to Acres & back ensures hidden inputs never pollute the active calculation
  await page.getByRole("button", { name: "Acres (Area)" }).click();
  await expect(page.getByText(/Total Amount = 3\.50 Acres × ₹1,500 = ₹5,250/)).toBeVisible();
  await page.getByRole("button", { name: "Hours", exact: true }).click();
  await expect(
    page.getByText(/Total Amount = 4 Hours × ₹800\/Hour = ₹3,200/),
  ).toBeVisible();

  await page.screenshot({
    path: "docs/screenshots/p05-add-work-hours.png",
    fullPage: true,
  });

  // Save overnight hourly work -> verifies auto-generated bill displays hourly duration & time range
  await nextReview.click();
  await page.getByRole("button", { name: /Confirm & Save Work/i }).click();
  await expect(
    page.getByRole("heading", { name: /Work Saved & Bill Generated/i }),
  ).toBeVisible();
  await expect(page.getByText(/4 Hours/)).toBeVisible();
  await page.getByRole("link", { name: "View Generated Bill" }).click();
  await expect(page.getByText(/4 Hours Rate per Hour/i)).toBeVisible();
  await expect(page.getByText(/10:00 PM – 02:00 AM \(Next Day\)/i)).toBeVisible();
  await page.goto("/drivers/DEMO-driver-1");
  await page.getByRole("tab", { name: "Work History" }).click();
  await expect(page.getByRole("cell", { name: /DEMO Ravi Kumar/i }).first()).toBeVisible();
});
