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

export function documentHeading(page: Page, title: string): Locator {
  return page.getByRole("banner").getByRole("heading", { level: 1, name: title, exact: true });
}

export function documentText(page: Page): Locator {
  return page.getByRole("region", { name: "Document text", exact: true });
}

export function documentMode(page: Page): Locator {
  return page.locator('[data-slot="knowledge-editor"]');
}

export async function expectDocumentOpen(page: Page) {
  await expect(page.locator('[data-slot="wordcraft-editor"]')).toHaveAttribute("data-phase", "open", { timeout: 60_000 });
}

export async function expectViewing(page: Page, title: string) {
  await expect(documentHeading(page, title)).toBeVisible({ timeout: 30_000 });
  await expect(documentMode(page)).toHaveAttribute("data-mode", "viewing");
  await expectDocumentOpen(page);
  await expect(page.locator('[data-slot="document-mode"]')).toContainText("Viewing");
  await expect(titleBox(page)).toHaveCount(0);
  await expect(saveStatus(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Undo|Redo)$/ })).toHaveCount(0);
}

export async function startEditing(page: Page, title: string) {
  await page.getByRole("banner").getByRole("button", { name: "Edit", exact: true }).click();
  await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
  await expect(documentMode(page)).toHaveAttribute("data-mode", "editing");
  await expectDocumentOpen(page);
}

export async function editorText(j: Journey): Promise<string> {
  return j
    .editor()
    .locator("body")
    .evaluate(async () => {
      const api = (window as unknown as { wordcraft: { docInspect(): Promise<{ blocks: { text: string }[] }> } }).wordcraft;
      const doc = await api.docInspect();
      return doc.blocks.map((b) => b.text).join("\n");
    });
}

export async function editorLinks(j: Journey): Promise<string[]> {
  return j
    .editor()
    .locator("body")
    .evaluate(async () => {
      type Block = { runs?: { props?: { link?: string } }[] };
      const api = (window as unknown as { wordcraft: { docInspect(): Promise<{ blocks: Block[] }> } }).wordcraft;
      const doc = await api.docInspect();
      return doc.blocks.flatMap((b) => (b.runs ?? []).flatMap((r) => (r.props?.link ? [r.props.link] : [])));
    });
}

type Caret = { x: number; y: number; h: number };

export async function clickDocumentText(j: Journey, page: Page, text: string) {
  const caret = await j
    .editor()
    .locator("body")
    .evaluate(async (_, needle) => {
      const api = (window as unknown as {
        wordcraft: { execute(c: string, a?: unknown): Promise<unknown>; uiInspect(): Promise<{ caret: Caret }> };
      }).wordcraft;
      await api.execute("edit.find", { text: needle });
      const ui = await api.uiInspect();
      await api.execute("caret.docStart", {});
      return ui.caret;
    }, text);
  const frame = await page.locator('iframe[src*="/editor/"]').boundingBox();
  if (!frame) throw new Error("editor frame is not visible");
  await page.mouse.click(frame.x + caret.x - 20, frame.y + caret.y + caret.h / 2);
}

export async function openInfo(page: Page): Promise<Locator> {
  await moreAction(page, "Info");
  const sheet = page.getByRole("dialog", { name: "Info" });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeEditor(j: Journey, page: Page) {
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(titleBox(page)).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
  await j.settle(800);
}

export function documentMore(page: Page): Locator {
  return page.getByRole("banner").getByRole("button", { name: "More", exact: true });
}

export async function moreAction(page: Page, item: string) {
  await documentMore(page).click();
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

export async function knowledgeFilter(page: Page, name: string): Promise<Locator> {
  const search = page.getByRole("main").getByRole("search", { name: "Search knowledge" });
  const box = search.getByRole("combobox", { name, exact: true });
  if (!(await box.isVisible())) {
    const toggle = search.getByRole("button", { name: /^Filters/ });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
  await expect(box).toBeVisible();
  return box;
}

export async function chooseKnowledgeFilter(page: Page, name: string, option: string): Promise<Locator> {
  const box = await knowledgeFilter(page, name);
  await box.click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(box).toHaveText(new RegExp(option));
  return box;
}
