import { expect, test } from "@playwright/test";

test("compact farmer account keeps balances, actions and language state", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  test.skip(process.env.VITE_USE_MOCK_API !== "true", "Requires DEMO mode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/farmers/DEMO-farmer-1");
  const cards = page.getByTestId("farmer-work-card");
  await expect(cards).toHaveCount(5);
  await expect(cards.getByRole("button", { expanded: false })).toHaveCount(5);
  await expect(page.getByLabel("Lifetime account totals")).toContainText("23,600");
  await expect(page.getByLabel("Lifetime account totals")).toContainText("14,000");
  await expect(page.getByLabel("Lifetime account totals")).toContainText("9,600");
  await expect(cards.first()).toContainText("4 Acres × ₹1,500/Acre");
  await expect(cards.first().getByRole("progressbar")).toHaveCount(1);
  await page.getByRole("button", { name: "Download PDF" }).click();
  await expect(page.getByRole("menuitem", { name: "Complete account" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Current filters" })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("button", { name: "తెలుగు" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page.getByRole("heading", { name: "ఖాతా సారాంశం" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "పని, చెల్లింపుల చరిత్ర" })).toBeVisible();
  await expect(cards.first()).toContainText("4 ఎకరాలు × ₹1,500/ఎకరం");
  await expect(page.getByLabel("మొత్తం ఖాతా వివరాలు")).toContainText("23,600");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("farmer-premium-telugu-desktop.png"), fullPage: true, animations: "disabled" });

  await cards.first().getByRole("button", { expanded: false }).click();
  await expect(cards.first().getByRole("button", { expanded: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page.getByRole("heading", { name: "ఖాతా సారాంశం" })).toBeVisible();

  await page.getByRole("button", { name: "భాష" }).click();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { name: "खाते का सार" })).toBeVisible();
  await expect(cards.first()).toContainText("4 एकड़ × ₹1,500/एकड़");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("farmer-premium-hindi-desktop.png"), fullPage: true, animations: "disabled" });

  await page.setViewportSize({ width: 768, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("farmer-premium-tablet.png"), fullPage: true, animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("farmer-premium-mobile.png"), fullPage: true, animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
});
