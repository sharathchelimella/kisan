import { expect, test } from "@playwright/test";

test("DEMO dashboard shows a compact, linked business overview", async ({
  page,
}) => {
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Total Work Amount/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Total Collections/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Pending Amount/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Completed Works/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Total Collections/ }),
  ).toHaveAttribute("href", /\/activities\?type=PAYMENT&from=/);
  await expect(
    page.getByRole("link", { name: /Completed Works/ }),
  ).toHaveAttribute("href", /\/jobs\?state=BILLED&from=/);
  await expect(page.getByText(/23,600/).first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Outstanding Payments" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Machinery Utilization" }),
  ).toBeVisible();
  await expect(page.getByText("Not enough data")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /View All Machinery/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "12 Months" }).click();
  await expect(page.getByRole("button", { name: "12 Months" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({
    path: "output/screenshots/dashboard-premium-desktop.png",
    fullPage: true,
  });
  await page.locator('a[href^="/machinery?equipmentId="]').first().click();
  await expect(page).toHaveURL(/\/machinery\?equipmentId=/);
  await expect(page.getByText(/selected\)/).first()).toBeVisible();
  await page.goBack();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.screenshot({
    path: "output/screenshots/dashboard-premium-mobile.png",
    fullPage: true,
  });
});
