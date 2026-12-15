import type { Locator, Page } from "@playwright/test";

import { expect, type Journey } from "./journey";

export type DocumentTemplate = "Blank document" | "SOP" | "Guide";

export function titleBox(page: Page): Locator {
  return page.getByRole("textbox", { name: "Title", exact: true });
}

export function saveStatus(page: Page): Locator {
  return page.locator('[data-slot="save-status"]');
}

export async function newDocument(j: Journey, page: Page, template: DocumentTemplate) {
  await page.getByRole("main").getByRole("button", { name: "New document" }).first().click();
  await page.getByRole("menuitem", { name: template, exact: true }).click();
  await expect(titleBox(page)).toHaveValue("Untitled document", { timeout: 30_000 });
  await expect(j.editor().locator("canvas").first()).toBeVisible({ timeout: 30_000 });
  await j.settle(1500);
}

export async function renameDocument(page: Page, title: string) {
  const box = titleBox(page);
  await box.click();
  await box.fill(title);
  await box.press("Enter");
  await expect(box).toHaveValue(title);
  await expect(box).not.toBeFocused();
}

export async function typeInDocument(
  j: Journey,
  page: Page,
  text: string,
  opts: { click?: boolean; replace?: boolean; append?: boolean } = {},
) {
  const canvas = j.editor().locator("canvas").first();
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await j.settle(1000);
  if (opts.click !== false) await canvas.click();
  if (opts.replace) {
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
  }
  if (opts.append) {
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type(text, { delay: 40 });
}

export async function expectSaved(page: Page) {
  await expect(saveStatus(page)).toHaveText("Saved", { timeout: 30_000 });
}

export async function closeEditor(j: Journey, page: Page) {
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(titleBox(page)).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
  await j.settle(800);
}

export async function moreAction(page: Page, item: string) {
  await page.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

export async function openVersionHistory(page: Page): Promise<Locator> {
  await moreAction(page, "Version history");
  const sheet = page.getByRole("dialog", { name: "Version history" });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeSheet(page: Page, sheet: Locator) {
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

export async function shareDocument(page: Page, opts: { publish: boolean; with?: string }) {
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Share" });
  await expect(dialog).toBeVisible();
  if (opts.with) {
    await dialog.getByRole("combobox", { name: "Share with" }).fill(opts.with);
    await page.getByRole("option", { name: new RegExp(`^${opts.with}`) }).first().click();
  }
  await dialog.getByRole("button", { name: opts.publish ? "Publish" : "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
}
