import fs from "node:fs";

import { expect, test } from "../lib/journey";
import { closeEditor, expectSaved, moreAction, newDocument, renameDocument, shareDocument, typeInDocument } from "../lib/knowledge";

test("J-W5 Mencari SOP dan mengunduh dokumennya", async ({ j, page }) => {
  await j.login("staff");
  const distinctiveSearchWord = `kunci${Date.now().toString(36)}`;
  const keyword = `${j.uid("SOP")} ${distinctiveSearchWord}`;
  const text = "JRN isi SOP untuk dibaca luring";
  const main = page.getByRole("main");

  await j.step(1, "Siapkan SOP JRN berisi dokumen (New document › SOP di Wordcraft, Share › Publish)", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "SOP");
    await renameDocument(page, keyword);
    await typeInDocument(j, page, text, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: keyword }).click();
    await expect(main.getByRole("heading", { level: 1, name: keyword })).toBeVisible();
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
  });

  await j.step(2, "Knowledge: ketik kata kunci di Search, filter Kind = SOP", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(distinctiveSearchWord);
    await main.getByRole("combobox", { name: "Kind" }).click();
    await page.getByRole("option", { name: "SOP", exact: true }).click();
    await expect(main.getByRole("combobox", { name: "Kind" })).toHaveText(/SOP/);
    const rows = main.getByRole("table", { name: "Knowledge" }).getByRole("rowgroup").nth(1).getByRole("row");
    await expect(rows.first()).toBeVisible();
    await expect(rows.filter({ hasNotText: distinctiveSearchWord })).toHaveCount(0);
    await expect(rows.filter({ hasNot: page.getByRole("cell", { name: "SOP", exact: true }) })).toHaveCount(0);
    await expect(rows.filter({ hasText: distinctiveSearchWord })).toHaveCount(1);
  });

  await j.step(3, "Buka hasil: tampilan baca tanpa editor", async () => {
    await main.getByRole("table", { name: "Knowledge" }).getByRole("link", { name: keyword, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: keyword })).toBeVisible();
    await expect(main.getByText(text)).toBeVisible();
    await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
  });

  await j.step(4, "More actions › Download DOCX", async () => {
    const dl = page.waitForEvent("download");
    await moreAction(page, "Download DOCX");
    const download = await dl;
    expect(download.suggestedFilename()).toMatch(/\.docx$/);
    const file = await download.path();
    expect(fs.statSync(file).size).toBeGreaterThan(0);
  });
});
