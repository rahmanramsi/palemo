import { expect, test } from "../lib/journey";
import {
  closeDocument,
  closePanel,
  documentText,
  expectReadOnly,
  expectSaved,
  knowledgeRow,
  moreAction,
  newDocument,
  openDocument,
  openPanel,
  openedForEditing,
  renameDocument,
  storedText,
  typeInDocument,
  versionBar,
} from "../lib/knowledge";

const firstText = "JRN teks satu";
const secondText = "JRN teks dua";

test("J-W6 Membuka riwayat versi dokumen membaca versi 1 dan memulihkannya", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff", { as: "Penulis knowledge (Staff)" });
  const title = `${j.uid("versi")} ${j.project}`;
  const main = page.getByRole("main");

  await j.step(1, `Knowledge › New document › ketik judul, Enter, ketik "${firstText}", tutup dokumen`, async () => {
    await j.nav("Knowledge");
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await newDocument(page);
    await renameDocument(page, title);
    await typeInDocument(page, firstText, { click: false });
    await expectSaved(page);
    await closeDocument(j, page);
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await expect(knowledgeRow(page, title)).toBeVisible();
  });

  const bar = versionBar(page);

  await j.step(2, `Buka draf; ganti isi menjadi "${secondText}", tutup, buka lagi`, async () => {
    await openDocument(page, title);
    await openedForEditing(page, title);
    expect(await storedText(page)).toContain(firstText);
    await typeInDocument(page, secondText, { replace: true });
    await expectSaved(page);
    await closeDocument(j, page);
    await openDocument(page, title);
    await openedForEditing(page, title);
    const text = await storedText(page);
    expect(text).toContain(secondText);
    expect(text).not.toContain(firstText);
  });

  await j.step(3, "More actions › Version history: dua versi; buka Version 1", async () => {
    const panel = await openPanel(page, "Version history");
    const rows = panel.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByRole("link", { name: /^Version 2\b/ })).toBeVisible();
    await expect(rows.nth(0).getByText("Current", { exact: true })).toBeVisible();
    await panel.getByRole("link", { name: /^Version 1\b/ }).click();
    await expect(bar.getByText("Version 1", { exact: true })).toBeVisible();
    if (!j.isMobile) await closePanel(panel);
    await expect(panel).toBeHidden();
    await expectReadOnly(page, title);
  });

  await j.step(4, `Versi 1 menampilkan "${firstText}" dan "Back to current version"`, async () => {
    await expect(documentText(page)).toContainText(firstText);
    await expect(documentText(page)).not.toContainText(secondText);
    const text = await storedText(page);
    expect(text).toContain(firstText);
    expect(text).not.toContain(secondText);
    await expect(bar.getByRole("link", { name: "Back to current version" })).toBeVisible();
  });

  await j.step(5, "Restore version 1 › konfirmasi", async () => {
    await bar.getByRole("button", { name: "Restore version 1" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Restore version 1?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Restore version", exact: true }).click();
    await expect(page.getByText("Version 1 restored")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(bar).toHaveCount(0);
  });

  await j.step(6, "Muat ulang: isi versi 1; riwayat berisi 3 versi", async () => {
    await j.reload();
    await expect(bar).toHaveCount(0);
    await expect(documentText(page)).toContainText(firstText);
    await expect(documentText(page)).not.toContainText(secondText);
    const text = await storedText(page);
    expect(text).toContain(firstText);
    expect(text).not.toContain(secondText);
    const panel = await openPanel(page, "Version history");
    const rows = panel.getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).getByRole("link", { name: /^Version 3\b/ })).toBeVisible();
    await expect(rows.nth(0).getByText("Current", { exact: true })).toBeVisible();
    await expect(rows.nth(0).getByText("Restored from version 1")).toBeVisible();
    await expect(rows.nth(1).getByRole("link", { name: /^Version 2\b/ })).toBeVisible();
    await expect(rows.nth(2).getByRole("link", { name: /^Version 1\b/ })).toBeVisible();
    await closePanel(panel);
  });

  await j.step(7, "Hapus dokumen uji (More actions › Delete document)", async () => {
    await moreAction(page, "Delete document");
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Delete document" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await expect(knowledgeRow(page, title)).toHaveCount(0);
  });
});
