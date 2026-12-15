import { expect, test, type Page } from "@playwright/test";

async function signInAsStaff(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as…" }).click();
  await page.getByRole("group", { name: "Palemo Dev" }).getByRole("menuitem", { name: /^Staff\b/ }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
}

async function expectSettingsTheme(page: Page, label: string) {
  await page.goto("/settings");
  await expect(page.getByRole("main").getByRole("combobox", { name: "Theme" })).toContainText(label);
}

test.describe("Theme in the account menu (desktop)", () => {
  async function openAccountMenu(page: Page) {
    await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      if (!(await page.getByRole("menu").isVisible())) await page.locator("[data-sidebar-account]").click();
      await expect(page.getByRole("menuitemradio", { name: "System" })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
  }

  test("radio items switch the theme and stay in sync with My settings", async ({ page }) => {
    await signInAsStaff(page);
    try {
      await openAccountMenu(page);
      await page.getByRole("menuitemradio", { name: "System" }).click();
      await expect(page.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "true");
      const dark = page.getByRole("menuitemradio", { name: "Dark" });
      await dark.click();
      await expect(dark).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "false");
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await expectSettingsTheme(page, "Dark");
      await page.reload();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await openAccountMenu(page);
      await expect(page.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    } finally {
      await page.goto("/");
      await openAccountMenu(page);
      await page.getByRole("menuitemradio", { name: "System" }).click();
      await expectSettingsTheme(page, "System");
    }
  });
});

test.describe("Theme in the More sheet (phone)", () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  async function openAccountRegion(page: Page) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet).toBeVisible();
    return sheet.getByRole("region", { name: "Account" });
  }

  test("radios in the Account region switch the theme", async ({ page }) => {
    await signInAsStaff(page);
    try {
      const account = await openAccountRegion(page);
      await account.getByRole("radio", { name: "Light" }).click();
      await expect(account.getByRole("radio", { name: "Light" })).toBeChecked();
      await expect(account.getByRole("radio", { name: "System" })).not.toBeChecked();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await account.getByRole("radio", { name: "Dark" }).click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await expectSettingsTheme(page, "Dark");
    } finally {
      await page.goto("/");
      const account = await openAccountRegion(page);
      await account.getByRole("radio", { name: "System" }).click();
      await expect(account.getByRole("radio", { name: "System" })).toBeChecked();
      await expectSettingsTheme(page, "System");
    }
  });
});
