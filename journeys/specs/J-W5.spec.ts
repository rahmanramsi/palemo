import fs from "node:fs";

import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeEditor,
  documentText,
  expectSaved,
  expectViewing,
  moreAction,
  newDocument,
  renameDocument,
  shareDocument,
  titleBox,
  typeInDocument,
  knowledgeRow,
  openDocument,
} from "../lib/knowledge";

test("J-W5 Mencari SOP dan mengunduh dokumennya", async ({ j, page }) => {
  await j.login("staff");
  const distinctiveSearchWord = `kunci${Date.now().toString(36)}`;
  const keyword = `${j.uid("SOP")} ${distinctiveSearchWord}`;
  const text = "JRN isi SOP untuk dibaca luring";
  const main = page.getByRole("main");

  await j.step(1, "Siapkan SOP JRN berisi dokumen (New document › SOP, isi, Share › Publish, tutup editor)", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "SOP");
    await renameDocument(page, keyword);
    await typeInDocument(j, page, text, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await openDocument(page, keyword);
    await expect(titleBox(page)).toHaveValue(keyword, { timeout: 30_000 });
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeEditor(j, page);
  });

  await j.step(2, "Knowledge: ketik kata kunci di Search, filter Kind = SOP", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(distinctiveSearchWord);
    await chooseKnowledgeFilter(page, "Kind", "SOP");
    await expect(knowledgeRow(page, keyword)).toBeVisible();
    const rows = main.getByRole("region", { name: "Knowledge", exact: true }).getByRole("listitem");
    await expect(rows.filter({ hasNotText: distinctiveSearchWord })).toHaveCount(0);
    await expect(rows.filter({ hasNotText: /SOP · / })).toHaveCount(0);
    await expect(rows.filter({ hasText: distinctiveSearchWord })).toHaveCount(1);
  });

  await j.step(3, "Buka hasil: dokumen terbit terbuka di Viewing dengan isinya", async () => {
    await openDocument(page, keyword);
    await expectViewing(page, keyword);
    await expect(documentText(page)).toContainText(text);
  });

  await j.step(4, "More › Download DOCX", async () => {
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await moreAction(page, "Download DOCX");
    const download = await dl;
    expect(download.suggestedFilename()).toMatch(/\.docx$/);
    const file = await download.path();
    expect(fs.statSync(file).size).toBeGreaterThan(0);
  });
});
