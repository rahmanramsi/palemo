import type { Locator, Page } from "@playwright/test";
import { expect, expectDrawerInPlace, type Journey } from "./journey";

export function navDrawer(page: Page): Locator {
  return page.getByRole("dialog", { name: /^(Navigation|Navigasi)$/ });
}

export async function openNavDrawer(page: Page): Promise<Locator> {
  const drawer = navDrawer(page);
  if (await drawer.isVisible().catch(() => false)) return drawer;
  await page.getByRole("main").getByRole("button", { name: /^(Open navigation|Buka navigasi)(,|$)/ }).first().click();
  await expect(drawer).toBeVisible();
  await expectDrawerInPlace(navDrawer(page));
  return drawer;
}

export async function shellRoot(j: Journey): Promise<Locator> {
  return j.isMobile ? openNavDrawer(j.page) : j.page.getByRole("complementary", { name: /^(Sidebar|Bilah samping)$/ });
}

export async function workPanel(j: Journey): Promise<Locator> {
  const root = await shellRoot(j);
  return root.getByRole("navigation", { name: "Work" });
}

export async function openInbox(j: Journey): Promise<Locator> {
  await j.nav(/^(Inbox|Kotak masuk)\b/);
  const main = j.page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: /^(Inbox|Kotak masuk)$/ })).toBeVisible();
  await expect(j.page).toHaveURL(/\/inbox(\?|$)/);
  return main;
}

export async function expectActiveNav(j: Journey, label: string | RegExp): Promise<void> {
  const root = await shellRoot(j);
  const name = typeof label === "string" ? new RegExp(`^(\\d+\\+?\\s*)?${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) : label;
  await expect(root.locator('a[aria-current="page"]').filter({ hasText: name, visible: true }).first(), `${name} is the active nav item`).toBeVisible();
  if (j.isMobile) {
    await j.page.keyboard.press("Escape");
    await expect(navDrawer(j.page)).toBeHidden();
  }
}
