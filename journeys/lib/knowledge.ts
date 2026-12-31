import fs from "node:fs";
import zlib from "node:zlib";

import type { Locator, Page } from "@playwright/test";

import { expect, isPhone, type Journey } from "./journey";

export type DocumentTemplate = "SOP" | "Guide";
export type DocumentPanelName = "Info" | "Comments" | "Version history";

const DOCUMENT_READY_TIMEOUT_MS = 60_000;
const DOCUMENT_END = process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End";
const ZIP_DIRECTORY_END = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const DEFLATED = 8;

function documentScreen(page: Page): Locator {
  return page.locator('[data-slot="document-screen"]');
}

export function documentBar(page: Page): Locator {
  return isPhone(page) ? documentScreen(page).locator("header") : page.locator('[data-slot="page-top-bar"]');
}

export function titleBox(page: Page): Locator {
  return page.getByRole("textbox", { name: "Document title", exact: true });
}

export function documentText(page: Page): Locator {
  return page.getByRole("region", { name: "Document", exact: true }).locator(".doc-text");
}

export function versionBar(page: Page): Locator {
  return page.locator('[data-slot="version-bar"]');
}

function editButton(page: Page): Locator {
  return documentBar(page).getByRole("button", { name: "Edit", exact: true });
}

function writableText(page: Page, title: string): Locator {
  return page.getByRole("textbox", { name: title, exact: true });
}

function readableText(page: Page, title: string): Locator {
  return page.getByRole("article", { name: title, exact: true });
}

export async function newDocument(page: Page, template?: DocumentTemplate) {
  await page.getByRole("main").getByRole("button", { name: "New document", exact: true }).first().click();
  await expect(titleBox(page)).toBeFocused({ timeout: DOCUMENT_READY_TIMEOUT_MS });
  await expect(titleBox(page)).toHaveValue("");
  const starters = page.getByRole("group", { name: "Start from" });
  await expect(starters.getByRole("button")).toHaveText(["SOP", "Guide", "Import Word file"], {
    timeout: DOCUMENT_READY_TIMEOUT_MS,
  });
  if (!template) return;
  await starters.getByRole("button", { name: template, exact: true }).click();
  await expect(starters).toHaveCount(0);
  await expect(documentText(page).getByRole("heading").first()).toBeVisible();
}

export async function renameDocument(page: Page, title: string) {
  const box = titleBox(page);
  await box.fill(title);
  await box.press("Enter");
  await expect(box).toHaveValue(title);
  await expect(documentText(page)).toBeFocused();
}

export async function typeInDocument(
  page: Page,
  text: string,
  opts: { click?: boolean; replace?: boolean; append?: boolean } = {},
) {
  const area = documentText(page);
  if (opts.click !== false) await (isPhone(page) ? area.tap() : area.click());
  await expect(area).toBeFocused();
  if (opts.replace) {
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
  }
  if (opts.append) {
    await page.keyboard.press(DOCUMENT_END);
    if ((await area.locator("> *").last().innerText()).trim() !== "") await page.keyboard.press("Enter");
  }
  await page.keyboard.type(text, { delay: 40 });
  await expect(area).toContainText(text);
}

export async function expectSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toHaveCount(1, { timeout: 30_000 });
}

export async function expectEditable(page: Page, title: string) {
  await expect(writableText(page, title)).toBeVisible({ timeout: DOCUMENT_READY_TIMEOUT_MS });
  await expect(titleBox(page)).toHaveValue(title);
}

export async function expectReadOnly(page: Page, title: string) {
  await expect(readableText(page, title)).toBeVisible({ timeout: DOCUMENT_READY_TIMEOUT_MS });
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  await expect(titleBox(page)).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Text format" })).toHaveCount(0);
  await expect(documentBar(page).getByRole("button", { name: /^(Edit|Publish|Share|Undo|Redo)$/ })).toHaveCount(0);
}

export async function openedForEditing(page: Page, title: string) {
  if (isPhone(page)) {
    await expect(readableText(page, title)).toBeVisible({ timeout: DOCUMENT_READY_TIMEOUT_MS });
    await editButton(page).click();
  }
  await expectEditable(page, title);
}

type StoredNode = {
  type: string;
  text?: string;
  marks?: { type: string; attrs?: { href?: string } }[];
  content?: StoredNode[];
};

async function storedNodes(page: Page): Promise<StoredNode[]> {
  const address = new URL(page.url());
  const id = address.pathname.split("/")[2];
  const version = address.searchParams.get("version");
  const path = version ? `versions/${version}/content` : "content";
  const response = await page.request.get(`${address.origin}/api/v1/knowledge/${id}/document/${path}`);
  expect(response.status()).toBe(200);
  const { content } = (await response.json()) as { content: { schema: number; doc: StoredNode } };
  return textNodesOf(content.doc);
}

function textNodesOf(node: StoredNode): StoredNode[] {
  return node.type === "text" ? [node] : (node.content ?? []).flatMap(textNodesOf);
}

export async function storedText(page: Page): Promise<string> {
  return (await storedNodes(page)).map((node) => node.text ?? "").join("");
}

export async function storedLinks(page: Page): Promise<string[]> {
  return (await storedNodes(page)).flatMap((node) =>
    (node.marks ?? []).flatMap((mark) => (mark.type === "link" && mark.attrs?.href ? [mark.attrs.href] : [])),
  );
}

export function documentMore(page: Page): Locator {
  return documentBar(page).getByRole("button", { name: "More actions", exact: true });
}

export async function moreAction(page: Page, item: string) {
  await documentMore(page).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${escaped(item)}(\\s*\\d+)?$`) }).click();
}

export async function openPanel(page: Page, name: DocumentPanelName): Promise<Locator> {
  await moreAction(page, name);
  const panel = page.getByRole(isPhone(page) ? "dialog" : "complementary", { name, exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

export async function closePanel(panel: Locator) {
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toBeHidden();
}

export async function closeDocument(j: Journey, page: Page) {
  const done = documentBar(page).getByRole("button", { name: "Done", exact: true });
  if (isPhone(page) && (await done.isVisible())) {
    await done.click();
    await expect(editButton(page)).toBeVisible({ timeout: 30_000 });
  }
  await documentBar(page).getByRole("link", { name: "Knowledge", exact: true }).click();
  await expect(documentScreen(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Knowledge", exact: true })).toBeVisible();
  await j.settle(800);
}

export async function shareDocument(page: Page, opts: { publish: boolean; with?: string }) {
  const action = opts.publish ? "Publish" : "Share";
  if (isPhone(page)) await moreAction(page, action);
  else await documentBar(page).getByRole("button", { name: action, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share" });
  await expect(dialog).toBeVisible();
  if (opts.with) {
    await dialog.getByRole("combobox", { name: "Share with" }).fill(opts.with);
    await page.getByRole("option", { name: new RegExp(`^${escaped(opts.with)}`) }).first().click();
  }
  await dialog.getByRole("button", { name: opts.publish ? "Publish" : "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function downloadDocx(page: Page): Promise<string> {
  const started = page.waitForEvent("download", { timeout: 60_000 });
  await moreAction(page, "Download DOCX");
  const download = await started;
  expect(download.suggestedFilename()).toMatch(/\.docx$/);
  return wordText(await download.path());
}

function wordText(file: string): string {
  const zip = fs.readFileSync(file);
  const end = zip.lastIndexOf(ZIP_DIRECTORY_END);
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let entry = 0; entry < count; entry++) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === "word/document.xml") {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      const xml = zip.readUInt16LE(at + 10) === DEFLATED ? zlib.inflateRawSync(data) : data;
      return xml.toString("utf8").replace(/<[^>]+>/g, "");
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error("word/document.xml is missing from the download");
}

export async function knowledgeFilter(page: Page, name: string): Promise<Locator> {
  const search = page.getByRole("main").getByRole("search", { name: "Search knowledge" });
  const box = page.getByRole("dialog", { name: "Filter", exact: true }).getByRole("combobox", { name, exact: true });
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

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function knowledgeRows(page: Page): Locator {
  const main = page.getByRole("main");
  return isPhone(page)
    ? main.getByRole("listitem").filter({ has: page.locator('a[href*="/knowledge/"]') })
    : main.getByRole("table", { name: "Knowledge", exact: true }).getByRole("row").filter({ has: page.getByRole("link") });
}

export function knowledgeRow(page: Page, title: string): Locator {
  return knowledgeRows(page).filter({ has: page.getByText(title, { exact: true }) });
}

export async function openDocument(page: Page, title: string): Promise<void> {
  const row = knowledgeRow(page, title);
  const link = isPhone(page) ? row.getByRole("link") : row.getByRole("link", { name: title, exact: true });
  await link.click();
  await expect(documentText(page)).toBeVisible({ timeout: DOCUMENT_READY_TIMEOUT_MS });
}

export function knowledgeChip(page: Page, text: string): Locator {
  return page.getByRole("main").getByRole("button", { name: `Remove filter ${text}`, exact: true });
}
