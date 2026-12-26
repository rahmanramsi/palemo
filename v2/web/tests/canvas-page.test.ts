import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { setupI18n } from "@lingui/core";

import type { KnowledgeDetail } from "../src/api/generated/model/knowledgeDetail";
import type { KnowledgeReadingBlock } from "../src/api/generated/model/knowledgeReadingBlock";
import type { CanvasDocument } from "../src/features/knowledge/canvas/editor-library";
import { knownLossCodes, lossLabel } from "../src/features/knowledge/canvas/page/conversion-losses";
import { documentText } from "../src/features/knowledge/canvas/page/document-text";
import {
  pageMarks,
  type LaidOutElement,
  type LaidOutPosition,
} from "../src/features/knowledge/canvas/page/page-position";
import { templateContent } from "../src/features/knowledge/canvas/page/template-content";
import { contentMark } from "../src/features/knowledge/editor/use-document-session";

const i18n = setupI18n({ locale: "en", messages: { en: {} } });

describe("template content", () => {
  test("SOP has a heading and an empty paragraph per section", () => {
    const { data } = templateContent(i18n, "sop");
    expect(data.main.map((element) => element.type ?? "paragraph")).toEqual(
      Array.from({ length: 5 }, () => ["title", "paragraph"]).flat(),
    );
    expect(
      data.main.every((element) => element.type !== "title" || element["level"] === "second"),
    ).toBe(true);
  });

  test("blank is one empty paragraph on A4", () => {
    const { data, options } = templateContent(i18n, "blank");
    expect(data.main).toHaveLength(1);
    expect(options["width"]).toBe(794);
    expect(Object.keys(options)).not.toContain("watermark");
  });
});

describe("conversion losses", () => {
  test("every code of the server has a label", () => {
    const source = readFileSync(
      new URL("../../api/internal/canvasdoc/losses.go", import.meta.url),
      "utf8",
    );
    const codes = [...source.matchAll(/^\tLoss\w+\s*= "([a-z_]+)"$/gmu)].map((m) => m[1]);
    expect(codes.length).toBeGreaterThan(20);
    expect(knownLossCodes.toSorted()).toEqual(codes.toSorted() as string[]);
  });

  test("an unknown code has a general label", () => {
    expect(lossLabel("something_new")).toBe(lossLabel("other_new"));
  });
});

test("document text keeps paragraphs, cells and links", () => {
  const content: CanvasDocument = {
    version: "1.3.6",
    options: {},
    data: {
      main: [
        { type: "title", value: "", valueList: [{ value: "Purpose" }] },
        { value: "\nFirst " },
        { type: "hyperlink", value: "", url: "https://a.test", valueList: [{ value: "link" }] },
        {
          type: "table",
          value: "",
          trList: [{ tdList: [{ value: [{ value: "a" }] }, { value: [{ value: "b\nc" }] }] }],
        },
      ],
    },
  };
  expect(documentText(content)).toBe("Purpose\nFirst link\na\tb c");
});

test("content mark changes with content, not with metadata", () => {
  const item = {
    title: "A",
    version: 3,
    document: { version_id: "v1" },
    working_copy: { sha256: "s1" },
  } as KnowledgeDetail;
  expect(contentMark({ ...item, title: "B", version: 4 } as KnowledgeDetail)).toBe(
    contentMark(item),
  );
  expect(contentMark({ ...item, working_copy: null })).not.toBe(contentMark(item));
});

describe("page marks", () => {
  const block = (over: Partial<KnowledgeReadingBlock>): KnowledgeReadingBlock => ({
    type: "paragraph",
    level: 0,
    ordered: false,
    inlines: [],
    rows: [],
    image: null,
    ...over,
  });
  const text = (value: string) => block({ inlines: [{ text: value, href: null }] });
  const at = (pageNo: number, y: number): LaidOutPosition => ({
    pageNo,
    coordinate: { leftTop: [0, y], leftBottom: [0, y + 10] },
  });

  test("paragraphs, pictures and table rows get the place of their block", () => {
    const elements: LaidOutElement[] = [
      { value: "\u200b" },
      { value: "A" },
      { value: "b" },
      { value: "\u200b" },
      { value: "\u200b" },
      { value: "pic", type: "image" },
      {
        value: "",
        type: "table",
        trList: [
          { tdList: [{ positionList: [at(1, 5)] }] },
          { tdList: [{ positionList: [at(1, 20), at(1, 40)] }] },
        ],
      },
      { value: "\u200b" },
      { value: "Z" },
    ];
    const positions = elements.map((_, i) => at(0, i * 10));
    const blocks = [
      text("Ab"),
      block({ image: { name: "x.png" } as KnowledgeReadingBlock["image"] }),
      block({ type: "table" }),
      text("Z"),
      text("a note"),
    ];
    const marks = pageMarks(blocks, elements, positions);
    expect(marks.map(({ block: index, row }) => [index, row])).toEqual([
      [0, null],
      [1, null],
      [2, 0],
      [2, 1],
      [3, null],
    ]);
    expect(marks[0]?.from).toBe(positions[1] as LaidOutPosition);
    expect(marks[3]?.to.coordinate.leftTop[1]).toBe(40);
  });

  test("a paragraph the page does not have is skipped", () => {
    const elements: LaidOutElement[] = [{ value: "\u200b" }, { value: "B" }];
    const marks = pageMarks([text("A"), text("B")], elements, [at(0, 0), at(0, 0)]);
    expect(marks.map((mark) => mark.block)).toEqual([1]);
  });
});
