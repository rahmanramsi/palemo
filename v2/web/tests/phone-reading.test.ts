import { describe, expect, test } from "bun:test";
import { dirname, resolve } from "node:path";

import type { KnowledgeReadingBlock } from "../src/api/generated/model/knowledgeReadingBlock";
import { listTree, type ListNode } from "../src/features/knowledge/phone/list-tree";
import {
  readingPositionAt,
  readingScrollDelta,
  type ReadingMark,
} from "../src/features/knowledge/phone/reading-position";

const LINE = 100;
const marks: ReadingMark[] = [
  { block: 0, row: null },
  { block: 2, row: null },
  { block: 3, row: 0 },
  { block: 3, row: 1 },
  { block: 3, row: 2 },
  { block: 4, row: null },
];
const spans = [
  [0, 40],
  [50, 250],
  [260, 300],
  [300, 360],
  [360, 400],
  [410, 510],
] as const;
const edgesAt = (scrollTop: number) => (index: number) => ({
  top: LINE + (spans[index]?.[0] ?? 0) - scrollTop,
  bottom: LINE + (spans[index]?.[1] ?? 0) - scrollTop,
});

describe("reading position", () => {
  test.each([
    [0, { block: 0, row: null, offset: 0 }],
    [45, { block: 2, row: null, offset: 0 }],
    [100, { block: 2, row: null, offset: 0.25 }],
    [300, { block: 3, row: 1, offset: 0 }],
    [330, { block: 3, row: 1, offset: 0.5 }],
    [900, { block: 4, row: null, offset: 1 }],
  ])("at %d", (scrollTop, expected) => {
    expect(readingPositionAt(marks, edgesAt(scrollTop), LINE)).toEqual(expected);
  });

  test("returns to where it was read", () => {
    for (const scrollTop of [0, 50, 100, 199, 275, 300, 330, 390, 460]) {
      const position = readingPositionAt(marks, edgesAt(scrollTop), LINE);
      if (!position) throw new Error("no position");
      const delta = readingScrollDelta(marks, edgesAt(0), position, LINE);
      expect(Math.abs(delta - scrollTop)).toBeLessThanOrEqual(0.1);
    }
  });

  test("a place that is not drawn goes to the nearest one", () => {
    const to = (block: number, row: number | null, offset = 0) =>
      readingScrollDelta(marks, edgesAt(0), { block, row, offset }, LINE);
    expect(to(1, null, 0.9)).toBe(50);
    expect(to(3, null, 0.9)).toBe(260);
    expect(to(3, 9, 0.9)).toBe(360);
    expect(to(99, null)).toBe(410);
    expect(readingScrollDelta([], edgesAt(0), { block: 0, row: null, offset: 0 }, LINE)).toBe(0);
    expect(readingPositionAt([], edgesAt(0), LINE)).toBeNull();
  });
});

describe("lists", () => {
  const item = (level: number, ordered: boolean): KnowledgeReadingBlock => ({
    type: "list_item",
    level,
    ordered,
    image: null,
    inlines: [],
    rows: [],
  });
  const shape = (lists: ListNode[]): unknown =>
    lists.map((list) => [
      list.ordered ? "ol" : "ul",
      ...list.items.map((entry) =>
        entry.children.length > 0 ? [entry.index, shape(entry.children)] : entry.index,
      ),
    ]);
  const tree = (...items: [number, boolean][]) =>
    shape(
      listTree(items.map(([level, ordered], index) => ({ block: item(level, ordered), index }))),
    );

  test("numbering goes on after a nested bullet list", () => {
    expect(tree([1, true], [2, false], [2, false], [1, true])).toEqual([
      ["ol", [0, [["ul", 1, 2]]], 3],
    ]);
  });

  test("a skipped or shallower level keeps every item", () => {
    expect(tree([3, false], [1, false], [4, true], [2, true])).toEqual([
      ["ul", 0, [1, [["ol", 2, 3]]]],
    ]);
  });
});

const source = resolve(import.meta.dir, "../src");
const transpiler = new Bun.Transpiler({ loader: "tsx" });

async function fileOf(specifier: string, from: string): Promise<string | null> {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return null;
  const base = specifier.startsWith("@/")
    ? resolve(source, specifier.slice(2))
    : resolve(dirname(from), specifier);
  for (const end of ["", ".ts", ".tsx"]) {
    if (/\.[a-z]+$/u.test(base + end) && (await Bun.file(base + end).exists())) return base + end;
  }
  throw new Error(`${specifier} not found from ${from}`);
}

test("the screen imports no document editor, not even on demand", async () => {
  const start = resolve(source, "features/knowledge/phone/phone-reading-screen.tsx");
  const seen = new Set([start]);
  const packages = new Set<string>();
  for (const file of seen) {
    if (!/\.tsx?$/u.test(file)) continue;
    for (const { path } of transpiler.scanImports(await Bun.file(file).text())) {
      const next = await fileOf(path, file);
      if (next) seen.add(next);
      else packages.add(path);
    }
  }
  const files = [...seen].map((file) => file.slice(source.length + 1));
  expect(files).toContain("features/knowledge/components/knowledge-reading.tsx");
  expect(files.filter((file) => /knowledge\/canvas\//u.test(file))).toEqual([]);
  expect([...packages].filter((name) => /canvas-editor|tiptap/u.test(name))).toEqual([]);
});
