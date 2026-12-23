import type { Page } from "@playwright/test";
import { expect, test, type Journey } from "../lib/journey";
import {
  clickDocumentText,
  closeEditor,
  closeSheet,
  documentText,
  editorLinks,
  expectSaved,
  expectViewing,
  newDocument,
  openInfo,
  openVersionHistory,
  renameDocument,
  shareDocument,
  startEditing,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";

test("J-W2 Menerbitkan SOP dan memperbaruinya untuk tim", async ({ j, page }) => {
  const title = `${j.uid("SOP")} ${j.project}`;
  const task = `${j.uid("task SOP")} ${j.project}`;
  const first = "JRN langkah pertama";
  const second = "JRN langkah kedua";
  const main = page.getByRole("main");
  let taskAddress = "";

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Buat task JRN yang akan dirujuk SOP, buka, dan catat alamatnya", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${task}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(page).toHaveURL(/\/tasks\//);
    const { origin, pathname } = new URL(page.url());
    taskAddress = origin + pathname;
  });

  await j.step(2, "Knowledge › New document › SOP: judul, tulis isi, tutup editor, Share › Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "SOP");
    await renameDocument(page, title);
    await typeInDocument(j, page, first, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    const draftInfo = await openInfo(page);
    await expect(draftInfo.getByText("SOP", { exact: true }).first()).toBeVisible();
    await expect(draftInfo.getByText("Operations", { exact: true }).first()).toBeVisible();
    await closeSheet(page, draftInfo);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(first);
    const info = await openInfo(page);
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await closeSheet(page, info);
  });

  await j.step(3, `Edit: tambah "${second}", tautkan ke alamat task (Ctrl+K), tutup editor (versi 3)`, async () => {
    await startEditing(page, title);
    await typeInDocument(j, page, second, { append: true });
    await linkCurrentLine(j, page, taskAddress);
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(second);
    await expect(documentText(page).getByRole("link", { name: second })).toHaveAttribute("href", new URL(taskAddress).pathname);
    await expectCurrentVersion(page, 3);
    await closeEditor(j, page);
  });

  await j.step(4, "Penulis keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(5, "Supervisor: Knowledge › cari judul › buka: Viewing dengan isi sesi edit, versi terkini Version 3", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await main.getByRole("table", { name: "Knowledge" }).getByRole("link", { name: title, exact: true }).click();
    await expectViewing(page, title);
    await expectEditedVersion(page, first, second);
  });

  await j.step(6, "Muat ulang: isi dan versi tetap", async () => {
    await j.reload();
    await expectViewing(page, title);
    await expectEditedVersion(page, first, second);
  });

  await j.step(7, "Klik tautan di teks: task terbuka di aplikasi pada tab yang sama", async () => {
    await j.settle(1000);
    const pages = page.context().pages().length;
    await clickDocumentText(j, page, second);
    await expect(page).toHaveURL(/\/tasks\//, { timeout: 30_000 });
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    expect(page.context().pages()).toHaveLength(pages);
  });
});

async function linkCurrentLine(j: Journey, page: Page, address: string) {
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("ControlOrMeta+K");
  await j.settle(700);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(address, { delay: 10 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => editorLinks(j)).toContain(address);
}

async function expectCurrentVersion(page: Page, number: number) {
  const sheet = await openVersionHistory(page);
  const current = sheet.getByRole("listitem").filter({ hasText: "Current" });
  await expect(current.getByRole("link")).toHaveText(`Version ${number}`);
  await expect(sheet.getByRole("listitem")).toHaveCount(number);
  await closeSheet(page, sheet);
}

async function expectEditedVersion(page: Page, first: string, second: string) {
  await expect(documentText(page)).toContainText(first);
  await expect(documentText(page)).toContainText(second);
  await expectCurrentVersion(page, 3);
}
