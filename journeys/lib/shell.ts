import type { Locator, Page } from "@playwright/test";
import { expect, isPhone, navDrawer, shellRootOf, type Journey } from "./journey";

export { navDrawer, openNavDrawer, shellRootOf } from "./journey";

export async function shellRoot(j: Journey): Promise<Locator> {
  return shellRootOf(j.page);
}

export function mainNav(root: Locator): Locator {
  return root.getByRole("navigation", { name: /^(Main|Utama)$/ });
}

export async function closeNav(page: Page): Promise<void> {
  if (!isPhone(page)) return;
  const drawer = navDrawer(page);
  await expect(async () => {
    if (await drawer.isVisible().catch(() => false)) await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

export function bellPanel(page: Page): Locator {
  return page.getByRole("dialog", { name: /^(Notifications|Notifikasi)$/ });
}

export async function openBell(page: Page): Promise<Locator> {
  const panel = bellPanel(page);
  if (await panel.isVisible().catch(() => false)) return panel;
  await bellButton(await shellRootOf(page)).click();
  await expect(panel).toBeVisible();
  return panel;
}

export async function closeBell(page: Page): Promise<void> {
  if (await bellPanel(page).isVisible().catch(() => false)) await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();
  await closeNav(page);
}

export function bellButton(root: Locator): Locator {
  return root.getByRole("button", { name: /^(Notifications|Notifikasi)(,|$)/ });
}

export async function openInbox(j: Journey): Promise<Locator> {
  const panel = await openBell(j.page);
  await panel.getByRole("link", { name: /^(View all|Lihat semua)$/ }).click();
  const main = j.page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: /^(Notifications|Notifikasi)$/ })).toBeVisible();
  await expect(j.page).toHaveURL(/\/inbox(\?|$)/);
  await closeNav(j.page);
  return main;
}

export async function expectActiveNav(j: Journey, label: string | RegExp): Promise<void> {
  const root = await shellRoot(j);
  const name = typeof label === "string" ? new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(,|$)`) : label;
  await expect(mainNav(root).getByRole("link", { name }).first(), `${name} is the active nav item`).toHaveAttribute("aria-current", /^(page|true)$/);
  await closeNav(j.page);
}
