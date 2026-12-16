import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  documentMode,
  documentText,
  editorText,
  expectDocumentOpen,
  expectSaved,
  moreAction,
  newDocument,
  openVersionHistory,
  renameDocument,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";

const firstText = "JRN teks satu";
const secondText = "JRN teks dua";

test("J-W6 Membuka riwayat versi dokumen membaca versi 1 dan memulihkannya", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff", { as: "Penulis knowledge (Staff)" });
  const title = `${j.uid("versi")} ${j.project}`;
  const main = page.getByRole("main");

  await j.step(1, `Knowledge › New document › Blank document: langsung ketik "${firstText}", beri judul, tutup editor`, async () => {
    await j.nav("Knowledge");
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await newDocument(j, page, "Blank document");
    await typeInDocument(j, page, firstText, { click: false });
    await expectSaved(page);
    await renameDocument(page, title);
    await closeEditor(j, page);
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await expect(main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title })).toBeVisible();
  });

  const knowledgeList = main.getByRole("table", { name: "Knowledge" }).or(main.getByRole("list", { name: "Knowledge" })).first();
  const banner = page.locator('[data-slot="version-banner"]');

  await j.step(2, `Buka draf: langsung Editing; ganti isi menjadi "${secondText}", tutup, buka lagi`, async () => {
    await knowledgeList.getByRole("link", { name: title, exact: true }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await expect(documentMode(page)).toHaveAttribute("data-mode", "editing");
    await expectDocumentOpen(page);
    expect(await editorText(j)).toContain(firstText);
    await typeInDocument(j, page, secondText, { replace: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await knowledgeList.getByRole("link", { name: title, exact: true }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await expectDocumentOpen(page);
    const text = await editorText(j);
    expect(text).toContain(secondText);
    expect(text).not.toContain(firstText);
  });

  await j.step(3, "More actions › Version history: dua versi; buka Version 1", async () => {
    const sheet = await openVersionHistory(page);
    const rows = sheet.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByRole("link")).toHaveText("Version 2");
    await expect(rows.nth(0).getByText("Current", { exact: true })).toBeVisible();
    await sheet.getByRole("link", { name: "Version 1", exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(banner.getByText("Version 1", { exact: true })).toBeVisible();
    await expect(documentMode(page)).toHaveAttribute("data-mode", "viewing");
    await expect(titleBox(page)).toHaveCount(0);
  });

  await j.step(4, `Versi 1 menampilkan "${firstText}" dan "Back to current version"`, async () => {
    await expectDocumentOpen(page);
    await expect(documentText(page)).toContainText(firstText);
    await expect(documentText(page)).not.toContainText(secondText);
    const text = await editorText(j);
    expect(text).toContain(firstText);
    expect(text).not.toContain(secondText);
    await expect(banner.getByRole("link", { name: "Back to current version" })).toBeVisible();
  });

  await j.step(5, "Restore version 1 › konfirmasi", async () => {
    await banner.getByRole("button", { name: "Restore version 1" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Restore version 1?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Restore version", exact: true }).click();
    await expect(page.getByText("Version 1 restored")).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  await j.step(6, "Muat ulang: isi versi 1; riwayat berisi 3 versi", async () => {
    await j.reload();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await expect(banner).toHaveCount(0);
    await expectDocumentOpen(page);
    const text = await editorText(j);
    expect(text).toContain(firstText);
    expect(text).not.toContain(secondText);
    const sheet = await openVersionHistory(page);
    const rows = sheet.getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).getByRole("link")).toHaveText("Version 3");
    await expect(rows.nth(0).getByText("Current", { exact: true })).toBeVisible();
    await expect(rows.nth(0).getByText("Restored from version 1")).toBeVisible();
    await expect(rows.nth(1).getByRole("link")).toHaveText("Version 2");
    await expect(rows.nth(2).getByRole("link")).toHaveText("Version 1");
    await closeSheet(page, sheet);
  });

  await j.step(7, "Hapus dokumen uji (More actions › Delete document)", async () => {
    await moreAction(page, "Delete document");
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Delete document" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });
});
