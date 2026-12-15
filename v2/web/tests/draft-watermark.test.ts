import { describe, expect, test } from "bun:test";

import {
  hasAnyWatermark,
  removeDraftWatermarkRuns,
  withoutDraftWatermark,
} from "../src/features/knowledge/editor/watermark";
import { someParts } from "../src/features/knowledge/editor/docx-package";

type Part = { name: string; text: string; deflate?: boolean };

function u16(n: number) {
  return [n & 0xff, (n >> 8) & 0xff];
}
function u32(n: number) {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

function zip(parts: Part[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: number[] = [];
  const central: number[] = [];
  for (const part of parts) {
    const name = encoder.encode(part.name);
    const raw = encoder.encode(part.text);
    const data = part.deflate ? Bun.deflateSync(raw) : raw;
    const crc = Bun.hash.crc32(raw);
    const offset = chunks.length;
    const method = part.deflate ? 8 : 0;
    chunks.push(
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0),
      ...u16(method),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(raw.length),
      ...u16(name.length),
      ...u16(0),
      ...name,
      ...data,
    );
    central.push(
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(0),
      ...u16(method),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(raw.length),
      ...u16(name.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset),
      ...name,
    );
  }
  const cdOffset = chunks.length;
  return new Uint8Array([
    ...chunks,
    ...central,
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(parts.length),
    ...u16(parts.length),
    ...u32(central.length),
    ...u32(cdOffset),
    ...u16(0),
  ]);
}

function shapeRun(text: string) {
  return `<w:r><w:rPr><w:noProof/></w:rPr><w:pict><v:shape id="PowerPlusWaterMarkObject1" type="#_x0000_t136"><v:textpath style="font-family:&quot;Inter&quot;" string="${text}"/></v:shape></w:pict></w:r>`;
}

const HEADER_TEXT = `<w:r><w:t>Kop surat</w:t></w:r>`;

function header(run: string) {
  return `<?xml version="1.0"?><w:hdr><w:p>${HEADER_TEXT}${run}</w:p></w:hdr>`;
}

describe("draft watermark", () => {
  test("removes only the DRAF/DRAFT watermark run and keeps header text", () => {
    for (const text of ["DRAF", "DRAFT"]) {
      const out = removeDraftWatermarkRuns(header(shapeRun(text)));
      expect(out).not.toContain("PowerPlusWaterMarkObject");
      expect(out).toContain(HEADER_TEXT);
    }
  });

  test("keeps a watermark with other text", () => {
    const xml = header(shapeRun("RAHASIA"));
    expect(removeDraftWatermarkRuns(xml)).toBe(xml);
  });

  test("rewrites a deflated header part and leaves other parts intact", async () => {
    const doc = "<w:document><w:body><w:p><w:r><w:t>Isi</w:t></w:r></w:p></w:body></w:document>";
    const bytes = zip([
      { name: "[Content_Types].xml", text: "<Types/>" },
      { name: "word/document.xml", text: doc, deflate: true },
      { name: "word/header1.xml", text: header(shapeRun("DRAF")), deflate: true },
    ]);
    expect(await hasAnyWatermark(bytes)).toBe(true);
    const cleaned = await withoutDraftWatermark(new Blob([bytes], { type: "x/docx" }));
    expect(cleaned.type).toBe("x/docx");
    const out = new Uint8Array(await cleaned.arrayBuffer());
    expect(await hasAnyWatermark(out)).toBe(false);
    const again = await withoutDraftWatermark(new Blob([out]));
    expect(new Uint8Array(await again.arrayBuffer())).toEqual(out);
    expect(
      await someParts(
        out,
        (n) => n === "word/document.xml",
        (x) => x === doc,
      ),
    ).toBe(true);
    expect(
      await someParts(
        out,
        (n) => n === "word/header1.xml",
        (x) => x.includes(HEADER_TEXT),
      ),
    ).toBe(true);
  });

  test("returns the same file when there is nothing to remove", async () => {
    const bytes = zip([{ name: "word/header1.xml", text: header(""), deflate: true }]);
    const blob = new Blob([bytes]);
    expect(await withoutDraftWatermark(blob)).toBe(blob);
    expect(await hasAnyWatermark(bytes)).toBe(false);
  });

  test("leaves a file that is not a zip unchanged", async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    expect(await withoutDraftWatermark(blob)).toBe(blob);
  });
});
