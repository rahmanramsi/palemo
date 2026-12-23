import fs from "node:fs";
import zlib from "node:zlib";

import { expect, test } from "../lib/journey";
import {
  closeEditor,
  expectSaved,
  expectViewing,
  moreAction,
  newDocument,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";

function zipParts(file: string): Map<string, string> {
  const buf = fs.readFileSync(file);
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const parts = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const skip = nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    parts.set(name, (method === 8 ? zlib.inflateRawSync(data) : data).toString("utf8"));
    at += 46 + skip;
  }
  return parts;
}

function watermarkParts(file: string): string[] {
  return [...zipParts(file)].filter(([, xml]) => xml.includes("PowerPlusWaterMarkObject")).map(([n]) => n);
}

test("J-W12 Draf tampil dengan watermark, file tersimpan tanpa watermark", async ({ j, page }, testInfo) => {
  const title = `${j.uid("dok draf")} ${j.project}`;
  const main = page.getByRole("main");

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document: draf terbuka dengan watermark DRAFT", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Blank document");
    await renameDocument(page, title);
    await typeInDocument(j, page, "JRN isi draf");
    await expectSaved(page);
    await expect(page.getByRole("banner").getByText("Draft", { exact: true })).toBeVisible();
    await j.settle(1500);
  });

  await j.step(2, "More › Export PDF: PDF draf diunduh", async () => {
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await moreAction(page, "Export PDF");
    const download = await dl;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    const target = testInfo.outputPath("draft.pdf");
    await download.saveAs(target);
    expect(fs.statSync(target).size).toBeGreaterThan(0);
  });

  await j.step(3, "More › Download DOCX: file draf tersimpan tanpa watermark", async () => {
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await moreAction(page, "Download DOCX");
    const download = await dl;
    const target = testInfo.outputPath("draft.docx");
    await download.saveAs(target);
    expect(watermarkParts(target)).toEqual([]);
    expect([...zipParts(target).values()].some((xml) => xml.includes("JRN isi draf"))).toBe(true);
  });

  await j.step(4, "Share › Publish dari editor: watermark hilang", async () => {
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await expect(page.getByRole("banner").getByText("Draft", { exact: true })).toBeHidden();
    await expectSaved(page);
    await j.settle(1500);
  });

  await j.step(5, "Tutup editor, muat ulang, Download DOCX versi terbit: tanpa watermark", async () => {
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await j.reload();
    await expectViewing(page, title);
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await moreAction(page, "Download DOCX");
    const download = await dl;
    const target = testInfo.outputPath("published.docx");
    await download.saveAs(target);
    expect(watermarkParts(target)).toEqual([]);
  });
});
