import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { escapeRe, toast } from "./division";
import { shellRoot } from "./shell";

export { closeShellDrawer, toast, toasts } from "./division";

export const TASK_NUMBER = /^[A-Z0-9]{1,10}-\d+$/;

export async function createTaskOnBoard(page: Page, title: string, opts: { requiresReview?: boolean } = {}): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Create task" });
  await page.getByRole("main").getByRole("button", { name: "Create task" }).first().click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Title" }).fill(title);
  await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
  if (opts.requiresReview) await dialog.getByRole("checkbox", { name: "Requires review" }).check();
  await dialog.getByRole("button", { name: "Create task" }).click();
  await expect(dialog).toBeHidden();
  await expect(toast(page, `Task “${title}” created`)).toBeVisible();
}

export async function openMoreMenu(scope: Locator): Promise<Locator> {
  await scope.getByRole("button", { name: "More", exact: true }).first().click();
  const menu = scope.page().getByRole("menu", { name: /^More\b/ });
  await expect(menu).toBeVisible();
  return menu;
}

export async function chooseMore(scope: Locator, item: string): Promise<void> {
  const menu = await openMoreMenu(scope);
  await menu.getByRole("menuitem", { name: item, exact: true }).click();
  await expect(menu).toBeHidden();
}

export async function expectMoreItem(scope: Locator, item: string): Promise<void> {
  const menu = await openMoreMenu(scope);
  await expect(menu.getByRole("menuitem", { name: item, exact: true })).toBeVisible();
  await scope.page().keyboard.press("Escape");
  await expect(menu).toBeHidden();
}

export async function pinnedSection(j: Journey): Promise<Locator> {
  return (await shellRoot(j)).getByRole("group", { name: "Pinned" });
}

export function pinnedLink(section: Locator, text: string): Locator {
  return section.getByRole("link", { name: new RegExp(`(^|, )${escapeRe(text)}$`) });
}

export function goalMap(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: /^Map of / });
}

export function mapCard(page: Page, name: string | RegExp): Locator {
  return goalMap(page).getByRole("article", typeof name === "string" ? { name, exact: true } : { name });
}

export function mapFold(page: Page, action: "Expand" | "Collapse", name: string): Locator {
  return goalMap(page).getByRole("button", { name: new RegExp(`^${action} ${escapeRe(name)}.*, \\d+ (objectives?|KPIs?)$`) });
}

export async function unfoldInMap(page: Page, name: string): Promise<void> {
  const folded = mapFold(page, "Expand", name);
  const open = mapFold(page, "Collapse", name);
  await expect(folded.or(open)).toBeVisible();
  if (await folded.isVisible()) await pressMapControl(folded);
  await expect(open).toHaveAttribute("aria-expanded", "true");
}

export async function pressMapControl(control: Locator): Promise<void> {
  await control.page().keyboard.press("Tab");
  await control.focus();
  await expect(control).toBeInViewport();
  await control.click();
}

export async function openCreatedTask(page: Page, title: string): Promise<void> {
  await expect(page.getByRole("dialog", { name: "Create task" })).toBeHidden();
  await toast(page, `Task “${title}” created`).getByRole("button", { name: "Open task" }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
}
