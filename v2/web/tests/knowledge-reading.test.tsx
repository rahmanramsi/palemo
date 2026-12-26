import { describe, expect, test } from "bun:test";

import type { KnowledgeReadingBlock } from "../src/api/generated/model/knowledgeReadingBlock";
import type { KnowledgeReadingInline } from "../src/api/generated/model/knowledgeReadingInline";
import { KnowledgeReading } from "../src/features/knowledge/components/knowledge-reading";
import { listTree } from "../src/features/knowledge/phone/list-tree";
import { renderHtml } from "./components/render";

const inline = (text: string, over: Partial<KnowledgeReadingInline> = {}) => ({
  text,
  href: null,
  ...over,
});
const block = (over: Partial<KnowledgeReadingBlock>): KnowledgeReadingBlock => ({
  type: "paragraph",
  level: 0,
  ordered: false,
  inlines: [],
  rows: [],
  image: null,
  ...over,
});
const item = (text: string, over: Partial<KnowledgeReadingBlock>) =>
  block({ type: "list_item", ordered: true, inlines: [inline(text)], ...over });
const render = (...blocks: KnowledgeReadingBlock[]) =>
  renderHtml(<KnowledgeReading blocks={blocks} compact />);
const listsIn = (html: string) =>
  [...html.matchAll(/<(ol|ul|li)\b([^>]*)>/gu)].map(([, tag, attributes = ""]) => {
    const kept = [...attributes.matchAll(/\b(type|start|value)="([^"]*)"/gu)];
    return [tag, ...kept.map(([, name, value]) => `${name}=${value}`)].join(" ");
  });
const visibleText = (html: string) => html.replace(/<[^>]*>/gu, "");

describe("text", () => {
  test("bold and italic are strong and em, one link stays one link", () => {
    const href = "https://example.com/a";
    const html = render(
      block({
        inlines: [
          inline("Baca "),
          inline("pan", { href, bold: true }),
          inline("duan", { href, italic: true }),
          inline(" ini", { bold: true, italic: true }),
        ],
      }),
    );
    expect(html).toContain("<strong>pan</strong><em>duan</em></a>");
    expect(html).toContain("<strong><em> ini</em></strong>");
    expect(html.match(/<a /gu)).toHaveLength(1);
    expect(visibleText(html)).toBe("Baca panduan ini");
  });

  test("a table cell has real links and keeps its text and row marks", () => {
    const html = render(
      block({
        type: "table",
        rows: [
          [[inline("Nama", { bold: true })], [inline("Tautan")]],
          [
            [],
            [
              inline("lihat "),
              inline("di sini", { href: "https://example.com/b" }),
              inline("\nx", { href: "javascript:alert(1)" }),
            ],
          ],
        ],
      }),
    );
    expect(html).toContain("<strong>Nama</strong>");
    expect(html).toContain(
      'href="https://example.com/b" target="_blank" rel="noopener noreferrer"',
    );
    expect(html).not.toContain("javascript:");
    expect(html.match(/data-block="0" data-row="[01]"/gu)).toHaveLength(2);
    expect(visibleText(html)).toBe("NamaTautanlihat di sini\nx");
  });

  test("markup in text and markers stays text", () => {
    const html = render(
      block({ inlines: [inline("<img src=x onerror=alert(1)>", { bold: true })] }),
      item("a", { number: 1, number_style: "decimal", marker: '"</style><script>\\' }),
    );
    expect(html).not.toMatch(/<(img|script|\/style)/u);
  });
});

describe("list numbers", () => {
  const n = (number: number, number_style: KnowledgeReadingBlock["number_style"], level = 0) =>
    item(`${number}`, { number, number_style, level });

  test("nested letters and roman numbers, and numbering that goes on", () => {
    const html = render(
      n(1, "decimal"),
      n(1, "lower_alpha", 1),
      n(1, "lower_roman", 2),
      n(2, "lower_alpha", 1),
      n(2, "decimal"),
      block({ inlines: [inline("selingan")] }),
      n(3, "decimal"),
    );
    expect(listsIn(html)).toEqual([
      "ol type=1 start=1",
      "li",
      "ol type=a start=1",
      "li",
      "ol type=i start=1",
      "li",
      "li",
      "li",
      "ol type=1 start=3",
      "li",
    ]);
    expect(html).toContain("list-style-type:lower-alpha");
  });

  test("a restart and another style begin a new list, a gap does not", () => {
    const html = render(
      n(4, "upper_roman"),
      n(6, "upper_roman"),
      n(1, "upper_roman"),
      n(2, "upper_alpha"),
    );
    expect(listsIn(html)).toEqual([
      "ol type=I start=4",
      "li",
      "li value=6",
      "ol type=I start=1",
      "li",
      "ol type=A start=2",
      "li",
    ]);
  });

  test("a marker of its own is shown as written and gets room", () => {
    const html = render(
      item("a", { number: 1, number_style: "lower_alpha", marker: "a)" }),
      item("b", { number: 2, number_style: "lower_alpha", marker: "Pasal b" }),
    );
    expect(html).toContain("list-style-type:&quot;a) &quot;");
    expect(html).toContain("list-style-type:&quot;Pasal b &quot;");
    expect(html).toContain("padding-inline-start:6.7ch");
    expect(render(n(28, "lower_roman"))).toContain("padding-inline-start:5.2ch");
    expect(render(n(99, "decimal"))).not.toContain("padding");
  });

  test("a further paragraph stays in its item with its own place", () => {
    const more = item("lagi", { ordered: false, continuation: true });
    const lists = listTree(
      [n(1, "decimal"), more, n(2, "decimal")].map((entry, index) => ({ block: entry, index })),
    );
    expect(lists[0]?.items.map(({ index, more: rest }) => [index, rest.length])).toEqual([
      [0, 1],
      [2, 0],
    ]);
    const html = render(n(1, "decimal"), more, n(2, "decimal"));
    expect(listsIn(html)).toEqual(["ol type=1 start=1", "li", "li"]);
    expect(html).toContain('data-block="1"');
    expect(listsIn(render(more, n(1, "decimal"))).at(-1)).toBe("li");
  });
});
