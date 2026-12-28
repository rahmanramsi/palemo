import { expect, test } from "bun:test";

import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import { threadsOf } from "@/features/knowledge/canvas/comments/comment-queries";
import { DocumentPassages } from "@/features/knowledge/canvas/comments/document-passages";
import {
  anchorText,
  findPassage,
  groupMadeAt,
  markedPassages,
  markPassage,
  newGroupId,
  unmarkPassage,
  withoutGroups,
  type Passage,
} from "@/features/knowledge/canvas/comments/passages";
import type {
  CanvasDocument,
  CanvasEditorInstance,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";
import { isCommentShortcut } from "@/features/knowledge/canvas/shortcuts";

const letters = (text: string): CanvasElement[] => [...text].map((value) => ({ value }));
const passageOf = (main: CanvasElement[], start: number, end: number): Passage => {
  markPassage(main, { list: 0, start, end }, "probe");
  const passage = markedPassages(main).get("probe");
  unmarkPassage(main, "probe");
  if (!passage) throw new Error("no passage");
  return passage;
};
const table = (cell: CanvasElement[]): CanvasElement =>
  ({
    type: "table",
    value: "",
    trList: [{ height: 20, tdList: [{ colspan: 1, rowspan: 1, value: cell }] }],
  }) as unknown as CanvasElement;
const documentOf = (main: CanvasElement[]) =>
  ({ version: "1", data: { main }, options: {} }) as unknown as CanvasDocument;
const comment = (id: string, parent: string | null = null) =>
  ({ id, parent_id: parent, text: id }) as KnowledgeComment;

test("a passage is found again after text was added before it", () => {
  const wanted = passageOf(letters("satu dua tiga"), 5, 8);
  expect(wanted.text).toBe("dua");
  expect(findPassage(letters("nol satu dua tiga"), wanted)).toMatchObject({ start: 9, end: 12 });
});

test("of equal words the one with the same surroundings is chosen", () => {
  const wanted = passageOf(letters("a kata b kata c"), 9, 13);
  expect(findPassage(letters("x a kata b kata c"), wanted)).toMatchObject({ start: 11, end: 15 });
});

test("a passage whose words or surroundings are gone is not guessed", () => {
  const wanted = passageOf(letters("satu dua tiga"), 5, 8);
  expect(findPassage(letters("satu tiga"), wanted)).toBeNull();
  expect(findPassage(letters("lain dua lagi"), wanted)).toBeNull();
});

test("a passage in a table cell is marked and unmarked there only", () => {
  const cell = letters("isi sel");
  const main = [...letters("isi luar"), table(cell)];
  markPassage(main, { list: 1, start: 0, end: 3 }, "g");
  expect(markedPassages(main).get("g")).toMatchObject({ list: 1, text: "isi" });
  expect(main.slice(0, 8).some(({ groupIds }) => groupIds)).toBe(false);
  expect(unmarkPassage(main, "g")).toBe(true);
  expect(cell.every((element) => !("groupIds" in element))).toBe(true);
  expect(unmarkPassage(main, "g")).toBe(false);
});

test("equal table cells are told apart by the cells around them", () => {
  const rows = (...values: string[]) => [
    table(letters("Status")),
    ...values.map((v) => table(letters(v))),
  ];
  const main = rows("Kopi", "OK", "Teh", "OK", "Susu", "OK");
  markPassage(main, { list: 5, start: 0, end: 2 }, "g");
  const wanted = markedPassages(main).get("g") as Passage;
  expect(
    findPassage(rows("Baru", "OK", "Kopi", "OK", "Teh", "OK", "Susu", "OK"), wanted)?.list,
  ).toBe(7);
  expect(findPassage(rows("Kopi", "OK", "Teh", "", "Susu", "OK"), wanted)).toBeNull();
});

test("overlapping passages keep their own marks", () => {
  const main = letters("abcdef");
  markPassage(main, { list: 0, start: 0, end: 4 }, "one");
  markPassage(main, { list: 0, start: 2, end: 6 }, "two");
  unmarkPassage(main, "one");
  expect([...markedPassages(main)].map(([id, { text }]) => [id, text])).toEqual([["two", "cdef"]]);
});

test("the quoted text is one line of at most 160 characters", () => {
  const main = letters(`satu\n\u200b${"x".repeat(200)}`);
  const quoted = anchorText(passageOf(main, 0, main.length));
  expect(quoted.startsWith("satu xxx")).toBe(true);
  expect(quoted.length).toBe(160);
});

test("a group id carries the time it was made", () => {
  expect(groupMadeAt(newGroupId(1_790_000_000_000))).toBe(1_790_000_000_000);
  expect(groupMadeAt("word-comment-3")).toBe(0);
});

test("dropping marks copies the document and leaves other content alone", () => {
  const header = letters("kop");
  const main = [{ value: "a", groupIds: ["x", "y"] }, table([{ value: "b", groupIds: ["x"] }])];
  const before = documentOf(main);
  before.data.header = header;
  const after = withoutGroups(before, (groupId) => groupId === "x");
  expect([...markedPassages(after.data.main).keys()]).toEqual(["y"]);
  expect(markedPassages(before.data.main).has("x")).toBe(true);
  expect(after.data.header).toBe(header);
});

test("only marks known to have no comment are left out of a save", () => {
  const now = Date.now();
  const old = newGroupId(now - 3_600_000);
  const fresh = newGroupId(now);
  const commented = newGroupId(now - 3_600_000);
  const kept = (passages: DocumentPassages) => [
    ...markedPassages(
      passages.clean(
        documentOf([old, fresh, commented].map((id) => ({ value: "a", groupIds: [id] }))),
      ).data.main,
    ).keys(),
  ];
  const passages = new DocumentPassages();
  expect(kept(passages)).toEqual([old, fresh, commented]);
  passages.attach(null);
  passages.setThreads({ askedAt: now - 60_000, resolvedByGroup: new Map([[commented, true]]) });
  expect(kept(passages)).toEqual([old, fresh, commented]);
  passages.setThreads({ askedAt: now + 1000, resolvedByGroup: new Map([[commented, true]]) });
  expect(kept(passages)).toEqual([fresh, commented]);
  passages.forget(commented);
  expect(kept(passages)).toEqual([fresh]);
});

test("replies follow their comment and lost replies are left out", () => {
  const threads = threadsOf([
    comment("a"),
    comment("a1", "a"),
    comment("b"),
    comment("a2", "a"),
    comment("z1", "z"),
  ]);
  expect(threads.map(({ comment: { id }, replies }) => [id, replies.map((r) => r.id)])).toEqual([
    ["a", ["a1", "a2"]],
    ["b", []],
  ]);
});

test("the comment shortcut goes by the key, not the letter it types", () => {
  const press = (keys: Partial<KeyboardEvent>) =>
    isCommentShortcut({ code: "KeyM", key: "µ", shiftKey: false, ...keys } as KeyboardEvent);
  expect(press({ altKey: true, ctrlKey: true, metaKey: true })).toBe(true);
  expect(press({ altKey: false, ctrlKey: true, metaKey: true })).toBe(false);
  expect(press({ altKey: true, ctrlKey: true, metaKey: true, shiftKey: true })).toBe(false);
});

function editorWith(main: CanvasElement[]) {
  const state = { main, epoch: 1 };
  const nothing = () => undefined;
  const listeners = new Map<string, (payload: object) => void>();
  const editor = {
    command: { getOptions: () => ({}) },
    draw: {
      getOriginalMainElementList: () => state.main,
      getElementList: () => state.main,
      getMainHistoryEpoch: () => state.epoch,
      getGroup: () => ({ render: nothing, recordFillInfo: nothing, clearFillInfo: nothing }),
      render: nothing,
    },
    eventBus: { on: (name: string, listener: () => void) => listeners.set(name, listener) },
  } as unknown as CanvasEditorInstance;
  const show = (next: CanvasElement[], epoch: number) => {
    Object.assign(state, { main: next, epoch });
    listeners.get("contentChange")?.({});
  };
  return { editor, state, show };
}

test("undo and redo bring a passage back, also when the edit was never announced", () => {
  const passages = new DocumentPassages();
  const typed = letters("BARU Alfa bravo");
  const { editor, state, show } = editorWith(typed);
  passages.attach(editor);
  state.epoch = 2;
  const wanted = passageOf(typed, 0, 4);
  passages.place(wanted, "g");
  passages.setThreads({ askedAt: Date.now(), resolvedByGroup: new Map([["g", false]]) });
  show(letters("Alfa bravo"), 1);
  expect(passages.marks().size).toBe(0);
  show(letters("BARU Alfa bravo"), 2);
  expect(passages.marks().get("g")?.text).toBe("BARU");
});

test("a passage shortened by undo is whole again after redo", () => {
  const passages = new DocumentPassages();
  const typed = letters("BARUKATA Alfa");
  const { editor, show } = editorWith(typed);
  passages.attach(editor);
  passages.place(passageOf(typed, 0, 8), "g");
  passages.setThreads({ askedAt: Date.now(), resolvedByGroup: new Map([["g", false]]) });
  const shorter = letters("BARU Alfa");
  markPassage(shorter, { list: 0, start: 0, end: 4 }, "g");
  show(shorter, 0);
  passages.settle();
  const longer = letters("BARUKATA Alfa");
  markPassage(longer, { list: 0, start: 0, end: 4 }, "g");
  show(longer, 1);
  expect(passages.marks().get("g")?.text).toBe("BARUKATA");
});

test("a passage the writer deleted is not placed anywhere else", () => {
  const passages = new DocumentPassages();
  const main = letters("satu bravo dua, tiga bravo empat");
  const { editor, show } = editorWith(main);
  passages.attach(editor);
  passages.place(passageOf(main, 5, 10), "g");
  passages.setThreads({ askedAt: Date.now(), resolvedByGroup: new Map([["g", false]]) });
  show(letters("satu  dua, tiga bravo empat"), 5);
  passages.settle();
  expect(passages.marks().size).toBe(0);
});
