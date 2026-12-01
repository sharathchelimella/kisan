import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";

test("DEMO mode Farmers Management shows compact Total Farmers card, 5 columns, and working View Details & actions", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("kisan-language", "en"));
  await page.goto("/farmers");

  await expect(
    page.getByRole("heading", { level: 1, name: "Farmers Management" }),
  ).toBeVisible();

  // Only the compact Total Farmers summary card is displayed (no Total Work / Total Amount / Pending Amount cards)
  const summaryCard = page.getByLabel("Farmers summary");
  await expect(summaryCard).toBeVisible();
  await expect(summaryCard).toContainText("Total Farmers");
  await expect(summaryCard).toContainText("2");
  const summaryBox = await summaryCard.boundingBox();
  expect(summaryBox?.width ?? 9999).toBeLessThan(350);
  await expect(page.getByText("Total Work", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Paid Amount", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Pending Amount", { exact: true })).toHaveCount(0);

  // Table displays strictly the 5 directory columns in order
  const headers = await page.locator("table thead th").allInnerTexts();
  expect(headers.map((h) => h.trim())).toEqual([
    "S.No",
    "Farmer Name",
    "Phone Number",
    "Village",
    "Actions",
  ]);

  // The card follows its rows, and pagination sits immediately below it.
  const tableBox = await page.locator("table").boundingBox();
  expect(tableBox?.height ?? 999).toBeLessThan(260);
  const menuBoundaryBox = await page.locator("[data-menu-boundary]").boundingBox();
  expect(menuBoundaryBox).not.toBeNull();
  expect(menuBoundaryBox!.height).toBeLessThan(270);
  const paginationBox = await page.getByText(/Showing \d+.*of \d+ farmers/).boundingBox();
  expect(paginationBox).not.toBeNull();
  expect(paginationBox!.y - (menuBoundaryBox!.y + menuBoundaryBox!.height)).toBeLessThan(32);

  // The portal keeps the menu visible even when it extends beyond the compact card.
  await page.getByRole("button", { name: "Actions for DEMO Lakshmi Devi" }).click();
  const lakshmiMenuBox = await page.getByRole("menu").boundingBox();
  expect(lakshmiMenuBox).not.toBeNull();
  expect(lakshmiMenuBox!.y + lakshmiMenuBox!.height).toBeLessThanOrEqual(800);
  await page.keyboard.press("Escape");

  // Row 2 actions target the exact farmer and remain inside the viewport.
  await page.getByRole("button", { name: "Actions for DEMO Ravi Kumar" }).click();
  const raviMenuBox = await page.getByRole("menu").boundingBox();
  expect(raviMenuBox).not.toBeNull();
  expect(raviMenuBox!.y).toBeGreaterThanOrEqual(0);
  expect(raviMenuBox!.x).toBeGreaterThanOrEqual(0);
  expect(raviMenuBox!.x + raviMenuBox!.width).toBeLessThanOrEqual(1280);
  expect(raviMenuBox!.y + raviMenuBox!.height).toBeLessThanOrEqual(800);
  expect(await page.getByRole("menuitem").allInnerTexts()).toEqual([
    "View Details",
    "Add Work",
    "Edit Farmer",
    "Delete",
  ]);
  await expect(page.getByRole("menuitem", { name: "Add Work" })).toHaveAttribute(
    "href",
    "/jobs/new?farmerId=DEMO-farmer-1",
  );
  await expect(page.getByRole("menuitem", { name: "Edit Farmer" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();

  // View Details opens comprehensive single-page Farmer Account Statement
  await page.getByRole("menuitem", { name: "View Details" }).click();
  await expect(page).toHaveURL("/farmers/DEMO-farmer-1");
  await expect(page.getByRole("heading", { name: "Work & Payment History" })).toBeVisible();
  await expect(page.getByText(/23,600/).first()).toBeVisible();
  await expect(page.getByText(/14,000/).first()).toBeVisible();
  await expect(page.getByText(/9,600/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Collect Payment" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();

  await page.goto("/farmers");
  await page.getByRole("button", { name: "Actions for DEMO Ravi Kumar" }).click();
  await page.getByRole("menuitem", { name: "Add Work" }).click();
  await expect(page).toHaveURL("/jobs/new?farmerId=DEMO-farmer-1");
  await page.getByRole("navigation", { name: "Progress" }).getByRole("button").first().click();
  await expect(page.locator('button[aria-pressed="true"]')).toContainText("DEMO Ravi Kumar");

  await page.goto("/farmers");
  await page.getByRole("button", { name: "Actions for DEMO Ravi Kumar" }).click();
  await page.getByRole("menuitem", { name: "Edit Farmer" }).click();
  await expect(page.getByRole("heading", { name: "Edit Farmer Details" })).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel(/Farmer Full Name/)).toHaveValue("DEMO Ravi Kumar");
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Actions for DEMO Ravi Kumar" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Archive Farmer Record" })).toBeVisible();
  await expect(page.getByText(/Historical financial records will be safely preserved/)).toBeVisible();
});

for (const width of [360, 1440]) {
  test(`farmer directory create, duplicate review, edit, view details and delete at ${width}px`, async ({
    page,
    request,
  }, testInfo) => {
    test.skip(process.env.VITE_USE_MOCK_API === "true", "Uses live API server");
    const email = `farmer-owner-${width}@example.test`;
    const expires = Math.floor(Date.now() / 1000) + 600;
    const verificationCode =
      expires +
      "." +
      createHmac("sha256", "DEMO-playwright-secret-for-verified-registration")
        .update(JSON.stringify([email, expires]))
        .digest("hex");
    const password = "DEMO-strong-password!";
    const registered = await request.post("/api/v1/auth/register", {
      headers: { "X-Kisan-Request": "1" },
      data: {
        email,
        password,
        displayName: "DEMO",
        businessName: "DEMO",
        village: "DEMO",
        preferredLanguage: "en",
        verificationCode,
      },
    });
    expect(registered.status()).toBe(201);

    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/dashboard", { timeout: 15000 });

    await page.goto("/farmers");
    await expect(
      page.getByRole("heading", { level: 1, name: "Farmers Management" }),
    ).toBeVisible();

    const summaryCard = page.getByLabel("Farmers summary");
    await expect(summaryCard).toContainText("0");
    const summaryBox = await summaryCard.boundingBox();
    expect(summaryBox?.width ?? 9999).toBeLessThan(Math.min(width, 350));

    const headers = await page.locator("table thead th").allInnerTexts();
    expect(headers.map((h) => h.trim())).toEqual([
      "S.No",
      "Farmer Name",
      "Phone Number",
      "Village",
      "Actions",
    ]);

    // Create farmer via modal
    await page.getByRole("button", { name: "Add Farmer" }).click();
    await expect(page.getByRole("heading", { name: "Add New Farmer" })).toBeVisible();
    await page.getByRole("button", { name: "Create Farmer" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();

    await page.getByLabel(/Farmer Full Name/).fill("DEMO Farmer");
    await page.getByLabel(/Village/).fill("DEMO Village");
    await page.screenshot({
      path: testInfo.outputPath(`farmer-form-${width}.png`),
    });
    await page.getByRole("button", { name: "Create Farmer" }).click();

    await expect(page.getByRole("link", { name: /DEMO Farmer/ })).toBeVisible();
    await expect(summaryCard).toContainText("1");

    // Edit farmer via 3-dot action menu (including failure recovery)
    await page.getByRole("button", { name: "Actions for DEMO Farmer" }).click();
    await page.getByRole("menuitem", { name: "Edit Farmer" }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog.getByRole("heading", { name: "Edit Farmer Details" })).toBeVisible();
    await editDialog.getByLabel("Phone Number").fill("9876543210");

    await page.route("**/api/v1/farmers/*", async (route) => {
      if (route.request().method() === "PATCH")
        await route.fulfill({ status: 500, json: {} });
      else await route.continue();
    });
    await editDialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(editDialog.getByRole("alert")).toBeVisible();
    await expect(editDialog.getByLabel("Phone Number")).toHaveValue("9876543210");

    await page.unroute("**/api/v1/farmers/*");
    await editDialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("9876543210")).toBeVisible();

    // Duplicate warning check when creating similar farmer
    await page.getByRole("button", { name: "Add Farmer" }).click();
    await page.getByLabel(/Farmer Full Name/).fill("DEMO Farmer");
    await page.getByLabel(/Village/).fill("DEMO Village");
    await page.getByRole("button", { name: "Create Farmer" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Possible duplicate farmer detected",
    );
    await page.getByRole("button", { name: "Cancel" }).click();

    // Search & village filter
    await page
      .getByRole("searchbox", { name: "Search farmer by name or phone number" })
      .fill("demo   farmer");
    await expect(page.getByRole("link", { name: /DEMO Farmer/ })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`farmers-${width}.png`),
      fullPage: true,
    });

    // Click Farmer Name to open Farmer Details / Account Statement
    await page.getByRole("link", { name: /DEMO Farmer/ }).click();
    await expect(page.getByRole("heading", { name: "DEMO Farmer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Work & Payment History" })).toBeVisible();
    await expect(page.getByText("No work records match these filters.")).toBeVisible();

    // Return to directory and delete unused farmer
    await page.goto("/farmers");
    await page.getByRole("button", { name: "Actions for DEMO Farmer" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByRole("heading", { name: "Delete Farmer Record" })).toBeVisible();
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(summaryCard).toContainText("0");
    await expect(
      page.getByText("No farmers found matching your search or village filter."),
    ).toBeVisible();
  });
}
