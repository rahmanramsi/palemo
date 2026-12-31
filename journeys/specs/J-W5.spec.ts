import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeDocument,
  documentText,
  downloadDocx,
  expectEditable,
  expectSaved,
  knowledgeRow,
  knowledgeRows,
  newDocument,
  openDocument,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";

test("J-W5 Mencari SOP dan mengunduh dokumennya", async ({ j, page }) => {
  await j.login("staff");
  const distinctiveSearchWord = `kunci${Date.now().toString(36)}`;
  const keyword = `${j.uid("SOP")} ${distinctiveSearchWord}`;
  const text = "JRN isi SOP untuk dibaca luring";
  const main = page.getByRole("main");

  await j.step(1, "Siapkan SOP JRN berisi dokumen (New document › SOP, isi, Publish, tutup dokumen)", async () => {
    await j.nav("Knowledge");
    await newDocument(page, "SOP");
    await renameDocument(page, keyword);
    await typeInDocument(page, text, { append: true });
    await expectSaved(page);
    await closeDocument(j, page);
    await openDocument(page, keyword);
    await expectEditable(page, keyword);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeDocument(j, page);
  });

  await j.step(2, "Knowledge: ketik kata kunci di Search, filter Kind = SOP", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(distinctiveSearchWord);
    await chooseKnowledgeFilter(page, "Kind", "SOP");
    await expect(knowledgeRow(page, keyword)).toBeVisible();
    const rows = knowledgeRows(page);
    await expect(rows.filter({ hasNotText: distinctiveSearchWord })).toHaveCount(0);
    await expect(rows.filter({ hasNot: page.getByRole("cell", { name: "SOP", exact: true }) })).toHaveCount(0);
    await expect(rows.filter({ hasText: distinctiveSearchWord })).toHaveCount(1);
  });

  await j.step(3, "Buka hasil: dokumen terbit terbuka dengan isinya", async () => {
    await openDocument(page, keyword);
    await expectEditable(page, keyword);
    await expect(documentText(page)).toContainText(text);
  });

  await j.step(4, "More actions › Download DOCX: file Word berisi teks SOP", async () => {
    expect(await downloadDocx(page)).toContain(text);
  });
});
