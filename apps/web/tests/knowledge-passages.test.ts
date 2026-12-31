import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Transform } from "@tiptap/pm/transform";

import type { KnowledgePassage } from "../src/api/generated/model/knowledgePassage";
import { openStored } from "../src/features/knowledge/document/editor/canonical";
import { markWaiting } from "../src/features/knowledge/document/editor/comment-mark";
import { commentRanges } from "../src/features/knowledge/document/editor/comment-ranges";
import { flatText, passageAt, rangesOf } from "../src/features/knowledge/document/editor/passage";
import { documentExtensions } from "../src/features/knowledge/document/editor/schema";
import type { StoredDocument } from "../src/features/knowledge/document/editor/types";
import cases from "../../api/internal/richdoc/testdata/passages.json";

const schema = getSchema(documentExtensions({ documentId: "d", mediaBase: "/media/" }));
const open = (doc: unknown) => openStored(schema, doc as StoredDocument);
const line = (value: string) => schema.node("paragraph", null, value ? [schema.text(value)] : []);
const docOf = (...blocks: Node[]) => schema.node("doc", null, blocks);
const placeOf = (doc: Node, passage: KnowledgePassage) => {
  const flat = flatText(doc);
  const ranges = rangesOf(flat, passage);
  const [first] = ranges;
  if (!first) return null;
  const piece = flat.pieces.find(
    ({ pos, length }) => first.from >= pos && first.from < pos + length,
  );
  const at = (piece?.at ?? 0) + first.from - (piece?.pos ?? 0);
  const from = [...flat.text.slice(0, at)].length;
  return { from, to: from + [...passage.exact].length };
};

describe("passages shared with the server", () => {
  for (const { name, doc, text, passage, place } of cases) {
    test(name, () => {
      const opened = open(doc);
      expect(flatText(opened).text).toBe(text);
      expect(placeOf(opened, passage)).toEqual(place);
    });
  }
});

describe("a passage made from a selection", () => {
  test("is found at the same place, also among equal lines", () => {
    const doc = docOf(...Array.from({ length: 40 }, () => line("sama saja di sini")));
    for (const index of [0, 1, 17, 38, 39]) {
      const from = index * 19 + 6;
      const passage = passageAt(doc, { from, to: from + 4 });
      expect(passage?.exact).toBe("saja");
      expect(passage && rangesOf(flatText(doc), passage)).toEqual([{ from, to: from + 4 }]);
    }
  });

  test("is cut in characters, never inside one", () => {
    const doc = docOf(line("😀".repeat(3000)));
    const passage = passageAt(doc, { from: 201, to: 5001 });
    expect([...(passage?.exact ?? "")]).toHaveLength(1000);
    expect([...(passage?.prefix ?? "")]).toHaveLength(64);
    expect([...(passage?.suffix ?? "")]).toHaveLength(64);
    expect(JSON.stringify(passage)).not.toMatch(/\\ud/u);
  });

  test("needs text", () => {
    expect(passageAt(docOf(line("satu"), line("")), { from: 7, to: 7 })).toBeNull();
    expect(passageAt(docOf(line("a   b")), { from: 2, to: 4 })).toBeNull();
  });
});

describe("waiting comments", () => {
  const passage = { exact: "dua\ntiga", prefix: "satu ", suffix: " empat", nth: 0 };
  const doc = docOf(line("satu dua"), line("tiga empat"));

  test("are marked over blocks without changing the text", () => {
    const tr = new Transform(doc);
    expect(markWaiting(tr, [{ id: "k1", passage }])).toEqual(["k1"]);
    expect(tr.doc.textContent).toBe(doc.textContent);
    expect(commentRanges(tr.doc).map(({ from, to }) => tr.doc.textBetween(from, to))).toEqual([
      "dua",
      "tiga",
    ]);
    expect(markWaiting(tr, [{ id: "k1", passage }])).toEqual([]);
  });

  test("whose text is gone or whose id is unsafe are left out", () => {
    const tr = new Transform(doc);
    const gone = { ...passage, exact: "lima" };
    expect(
      markWaiting(tr, [
        { id: "k1", passage: gone },
        { id: "__proto__", passage },
      ]),
    ).toEqual([]);
    expect(tr.docChanged).toBe(false);
  });
});
