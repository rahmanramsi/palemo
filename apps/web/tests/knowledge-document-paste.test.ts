import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import { Window } from "happy-dom";
import { readFileSync } from "node:fs";

import { storedFrom } from "../src/features/knowledge/document/editor/canonical";
import { readPasted } from "../src/features/knowledge/document/editor/pasted-document";
import { numberingOf } from "../src/features/knowledge/document/editor/pasted-numbering";
import { holdStyles } from "../src/features/knowledge/document/editor/pasted-look";
import { documentExtensions } from "../src/features/knowledge/document/editor/schema";

const schema = getSchema(documentExtensions({ documentId: "d", mediaBase: "/media/" }));
const page = new Window();

function paste(html: string, takesTables = true) {
  const { body } = new page.DOMParser().parseFromString(html, "text/html");
  const read = readPasted(schema, body as unknown as Element, takesTables);
  const doc = schema.node("doc", null, read.content);
  doc.check();
  return { ...read, doc, lines: storedFrom(doc).doc.content ?? [] };
}
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/pasted/${name}-html.txt`, import.meta.url), "utf8");
const shape = (html: string) => paste(html).doc.toString();

test("reads the same document when inline styles are held for the content security policy", () => {
  for (const name of ["word", "google-docs"]) {
    const html = holdStyles(fixture(name));
    expect(html).not.toMatch(/<style|\sstyle=/i);
    expect(shape(html)).toBe(shape(fixture(name)));
  }
});

describe("from Word", () => {
  const { lines, doc, lostPictures } = paste(fixture("word"));

  test("keeps headings, formats and alignment", () => {
    expect(lines.slice(0, 2).map((line) => [line.type, line.attrs])).toEqual([
      ["heading", { level: 1 }],
      ["heading", { level: 1 }],
    ]);
    expect(doc.child(1).toString()).toBe('heading("Penerimaan barang")');
    expect(lines[2]?.attrs).toEqual({ textAlign: "center" });
    expect(
      lines[2]?.content?.filter((one) => one.marks).map((one) => [one.text, one.marks]),
    ).toEqual([
      ["tebal", [{ type: "bold" }]],
      ["miring", [{ type: "italic" }]],
      ["garis", [{ type: "underline" }]],
      ["coret", [{ type: "strike" }]],
      ["merah", [{ type: "textColor", attrs: { color: "#c00000" } }]],
      ["kuning", [{ type: "highlight", attrs: { color: "#ffff00" } }]],
      ["2", [{ type: "subscript" }]],
    ]);
    expect(lines[3]).toEqual({ type: "paragraph" });
  });

  test("rebuilds lists with their levels and numbering", () => {
    expect(doc.child(4).toString()).toBe(
      'orderedList(listItem(paragraph("Periksa surat jalan"), orderedList(listItem(paragraph("Nomor pesanan"), orderedList(listItem(paragraph("Tanggal")))))), listItem(paragraph("Hitung barang, lihat ", link("panduan"))))',
    );
    expect(JSON.stringify(lines[4]).match(/"numbering":"[^"]+"/g)).toEqual([
      '"numbering":"lower-alpha"',
      '"numbering":"lower-roman"',
    ]);
    expect(doc.child(5).toString()).toBe('bulletList(listItem(paragraph("Poin lepas")))');
  });

  test("keeps merged cells, cell colors and widths; an inner table becomes lines", () => {
    const rows = lines[6]?.content?.map((row) => row.content?.map((cell) => cell.attrs));
    expect(rows).toEqual([
      [
        { colspan: 2, colwidth: [150, 150], background: "#d9e2f3" },
        { rowspan: 2, colwidth: [150], background: "#1f3864" },
      ],
      [{ colwidth: [150] }, { colwidth: [150] }],
    ]);
    expect(doc.child(6).toString()).toContain('tableCell(paragraph("x | y"), paragraph)');
  });

  test("counts pictures it cannot reach", () => {
    expect(lostPictures).toBe(1);
    expect(doc.child(7).textContent).toBe("Setelah\tgambar");
  });
});

describe("from Google Docs", () => {
  const { lines, doc, lostPictures } = paste(fixture("google-docs"));

  test("keeps headings and formats without the outer bold", () => {
    expect(lines[0]).toEqual({
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Jadwal piket" }],
    });
    expect(lines[1]?.attrs).toEqual({ textAlign: "right" });
    expect(doc.child(1).toString()).toBe(
      'paragraph(bold("Tebal"), "  dua spasi ", highlight(textColor(italic(strike("coret")))), link("tautan"))',
    );
  });

  test("puts a list that follows an item inside that item", () => {
    expect(doc.child(3).toString()).toBe(
      'bulletList(listItem(paragraph("Satu"), orderedList(listItem(paragraph("Anak")))), listItem(paragraph("Dua")))',
    );
  });

  test("keeps the table and reports the remote picture", () => {
    expect(lines[4]?.content?.[0]?.content?.[0]?.attrs).toEqual({
      rowspan: 2,
      colwidth: [301],
      background: "#fff2cc",
    });
    expect(lostPictures).toBe(1);
  });
});

describe("from anywhere", () => {
  test("scripts, unsafe links and page colors stay out", () => {
    expect(
      shape(
        `<p style="color:#222;background:#fff">a<script>x()</script><a href="javascript:x">b</a><span style="background-color:#fff">c</span></p>`,
      ),
    ).toBe('doc(paragraph("abc"))');
  });

  test("a table inside a list or for a cell becomes lines", () => {
    const table = "<table><tr><td>a</td><td>b</td></tr></table>";
    expect(shape(`<ul><li>x${table}</li></ul>`)).toBe(
      'doc(bulletList(listItem(paragraph("x"), paragraph("a | b"))))',
    );
    expect(paste(table, false).doc.toString()).toBe('doc(paragraph("a | b"))');
  });

  test("too many columns are refused, not cut", () => {
    const row = "<td>a</td>".repeat(64);
    expect(paste(`<p>x</p><table><tr>${row}</tr></table>`).isTooBig).toBe(true);
  });

  test("uneven tables are filled to an exact grid", () => {
    const { lines } = paste(
      `<table><tr><td rowspan=5>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>`,
    );
    expect(lines[0]?.content?.map((row) => row.content?.length)).toEqual([3, 2]);
  });

  test("very deep lists and quotes stay within the nesting limit", () => {
    const depthOf = (html: string) => {
      let most = 0;
      const { doc } = paste(html);
      doc.descendants((_node, pos) => {
        most = Math.max(most, doc.resolve(pos).depth + 2);
      });
      return most;
    };
    expect(depthOf(`${"<ul><li>a".repeat(60)}`)).toBeLessThanOrEqual(40);
    expect(depthOf(`${"<blockquote>".repeat(60)}a`)).toBeLessThanOrEqual(40);
  });

  test("line breaks, code and data pictures", () => {
    expect(shape("a<br>b<br>")).toBe('doc(paragraph("a", hardBreak, "b"))');
    expect(shape("<pre>a\n  b\n</pre>")).toBe('doc(codeBlock("a\\n  b"))');
    expect(shape(`<p>a<img src="data:image/png;base64,AA==">b</p>`)).toBe(
      'doc(paragraph("a"), image, paragraph("b"))',
    );
  });

  test("list markers", () => {
    expect(numberingOf("iv.")).toEqual({ numbering: "lower-roman", start: 4 });
    expect(numberingOf("C)")).toEqual({ numbering: "upper-alpha", start: 3 });
    expect(numberingOf("2.")).toBeNull();
  });
});
