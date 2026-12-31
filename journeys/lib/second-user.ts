import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, ROLE_LABEL, type Role } from "./journey";

export type SecondUser = { page: Page; close: () => Promise<void> };

export async function openSecondUser(
  browser: Browser,
  baseURL: string | undefined,
  role: Role,
): Promise<SecondUser> {
  const context: BrowserContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sign in as…" });
  await expect(button).toBeVisible({ timeout: 30_000 });
  await button.click();
  await page
    .getByRole("group", { name: "Palemo Dev" })
    .getByRole("menuitem", { name: new RegExp(`^${ROLE_LABEL[role]}\\b`) })
    .click();
  await expect(
    page.getByRole("heading", { name: /^(Sign in|Masuk)$/ }),
  ).toBeHidden({ timeout: 45_000 });
  return { page, close: () => context.close().catch(() => undefined) };
}
