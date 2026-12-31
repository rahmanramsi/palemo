import type { Locator, Page } from "@playwright/test";

import { expect, type Journey } from "./journey";

export type DocumentTemplate = "Blank document" | "SOP" | "Guide";

const PHONE_BELOW_WIDTH = 768;

function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? PHONE_BELOW_WIDTH) < PHONE_BELOW_WIDTH;
}

function phoneReading(page: Page): Locator {
  return page.locator('[data-slot="phone-reading"]');
}

function phoneEditing(page: Page): Locator {
  return page.locator('[data-slot="phone-editing"]');
}

export function documentCanvas(page: Page): Locator {
  return page.locator('[data-slot="canvas-document"] canvas').first();
}

export function titleBox(page: Page): Locator {
  return page.getByRole("textbox", { name: "Title", exact: true });
}

export function saveStatus(page: Page): Locator {
  return page.locator('[data-slot="save-status"]');
}

export async function newDocument(j: Journey, page: Page, template: DocumentTemplate) {
  await page.getByRole("main").getByRole("button", { name: "New document" }).first().click();
  await page.getByRole("menuitem", { name: template, exact: true }).click();
  await expectEditing(page, "Untitled document");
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
  const canvas = documentCanvas(page);
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await j.settle(1000);
  if (opts.click !== false) await (isPhone(page) ? canvas.tap() : canvas.click());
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
  return isPhone(page)
    ? phoneReading(page).getByRole("article")
    : page.getByRole("region", { name: "Document text", exact: true });
}

export function documentMode(page: Page): Locator {
  return page.locator('[data-slot="knowledge-editor"]');
}

export async function expectDocumentOpen(page: Page) {
  const reading = phoneReading(page).getByRole("article");
  await expect(isPhone(page) ? reading.or(documentCanvas(page)) : documentCanvas(page)).toBeVisible({ timeout: 60_000 });
}

export async function expectViewing(page: Page, title: string) {
  await expect(documentHeading(page, title)).toBeVisible({ timeout: 30_000 });
  await expect(documentMode(page)).toHaveAttribute("data-mode", "viewing");
  await expectDocumentOpen(page);
  if (!isPhone(page)) await expect(page.locator('[data-slot="document-mode"]')).toContainText("Viewing");
  await expect(titleBox(page)).toHaveCount(0);
  await expect(saveStatus(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Undo|Redo)$/ })).toHaveCount(0);
}

async function expectEditing(page: Page, title: string) {
  await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
  await expect(documentMode(page)).toHaveAttribute("data-mode", "editing");
  await expect(documentCanvas(page)).toBeVisible({ timeout: 60_000 });
}

export async function startEditing(page: Page, title: string) {
  await page.getByRole("banner").getByRole("button", { name: "Edit", exact: true }).click();
  await expectEditing(page, title);
}

export async function openedForEditing(page: Page, title: string) {
  if (!isPhone(page)) return expectEditing(page, title);
  await expect(documentHeading(page, title)).toBeVisible({ timeout: 30_000 });
  await startEditing(page, title);
}

type StoredElement = {
  type?: string;
  value?: string;
  url?: string;
  valueList?: StoredElement[];
  trList?: { tdList: { value: StoredElement[] }[] }[];
};

async function storedElements(page: Page): Promise<StoredElement[]> {
  const address = new URL(page.url());
  const id = address.pathname.split("/")[2];
  const version = address.searchParams.get("version");
  const path = version ? `versions/${version}/content` : "content";
  const response = await page.request.get(`${address.origin}/api/v1/knowledge/${id}/document/${path}`);
  expect(response.status()).toBe(200);
  const { content } = (await response.json()) as { content: { data: { main: StoredElement[] } } };
  return content.data.main;
}

function nested(element: StoredElement): StoredElement[] {
  const cells = (element.trList ?? []).flatMap((row) => row.tdList.flatMap((cell) => cell.value));
  return [...(element.valueList ?? []), ...cells];
}

function textOf(elements: StoredElement[]): string {
  return elements
    .map((element) => {
      const inside = nested(element);
      if (inside.length > 0) return textOf(inside);
      return element.type === "image" ? "" : (element.value ?? "");
    })
    .join("");
}

function linksOf(elements: StoredElement[]): string[] {
  return elements.flatMap((element) => [...(element.url ? [element.url] : []), ...linksOf(nested(element))]);
}

export async function storedText(page: Page): Promise<string> {
  return textOf(await storedElements(page));
}

export async function storedLinks(page: Page): Promise<string[]> {
  return linksOf(await storedElements(page));
}

export async function clickOnlyLinkInDocument(page: Page) {
  const canvas = documentCanvas(page);
  const findLink = () =>
    canvas.evaluate((element) => {
      const { width, height } = element as HTMLCanvasElement;
      const pixels = (element as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, width, height).data;
      const [red, green, blue] = [0x05, 0x63, 0xc1];
      let [left, right, top, bottom] = [width, -1, height, -1];
      for (let at = 0; at < pixels.length; at += 4) {
        if (pixels[at] !== red || pixels[at + 1] !== green || pixels[at + 2] !== blue || pixels[at + 3] !== 255) continue;
        const x = (at / 4) % width;
        const y = Math.floor(at / 4 / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return right < 0 ? null : { x: (left + right) / 2 / width, y: (top + bottom) / 2 / height };
    });
  await expect.poll(findLink).not.toBeNull();
  const link = (await findLink())!;
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: link.x * box.width, y: link.y * box.height } });
}

export async function openInfo(page: Page): Promise<Locator> {
  await moreAction(page, "Open info");
  const sheet = page.getByRole("dialog", { name: "Info" });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeEditor(j: Journey, page: Page) {
  if (isPhone(page) && (await phoneEditing(page).isVisible())) {
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(phoneReading(page)).toBeVisible({ timeout: 30_000 });
  }
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(documentMode(page)).toHaveCount(0, { timeout: 30_000 });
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
  await moreAction(page, "Open version history");
  const sheet = page.getByRole("dialog", { name: "Version history" });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeSheet(page: Page, sheet: Locator) {
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

export async function shareDocument(page: Page, opts: { publish: boolean; with?: string }) {
  if (isPhone(page)) await moreAction(page, "Share");
  else await page.getByRole("button", { name: "Share", exact: true }).first().click();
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
  const box = page.getByRole("dialog", { name: "Filter knowledge" }).getByRole("combobox", { name, exact: true });
  if (!(await box.isVisible())) await search.getByRole("button", { name: /^Filter\b/ }).click();
  await expect(box).toBeVisible();
  return box;
}

export async function chooseKnowledgeFilter(page: Page, name: string, option: string): Promise<void> {
  const box = await knowledgeFilter(page, name);
  await box.click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(box).toHaveText(new RegExp(option));
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
}

export function knowledgeRow(page: Page, title: string): Locator {
  const name = new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`);
  return page.getByRole("main").getByRole("region", { name: "Knowledge", exact: true }).getByRole("link", { name }).first();
}

export async function openDocument(page: Page, title: string): Promise<void> {
  await knowledgeRow(page, title).click();
  if (isPhone(page)) return;
  const reader = page.getByRole("main").getByRole("region", { name: "Document", exact: true });
  await expect(reader.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
  await reader.getByRole("link", { name: "Open", exact: true }).click();
}

export function knowledgeChip(page: Page, text: string): Locator {
  return page.getByRole("main").getByRole("button", { name: `Remove filter ${text}`, exact: true });
}
