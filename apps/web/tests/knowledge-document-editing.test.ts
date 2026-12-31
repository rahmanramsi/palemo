import { describe, expect, test } from "bun:test";
import { getSchema, type Editor } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import { Slice, type Node } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";

import { blockAtCaret } from "../src/features/knowledge/document/editor/move-block";
import {
  cancelDraft,
  commentExtension,
  commitDraft,
  draftKey,
  removeComment,
  startDraft,
} from "../src/features/knowledge/document/editor/comment-mark";
import {
  commentIdsIn,
  commentRanges,
  keepComments,
} from "../src/features/knowledge/document/editor/comment-ranges";
import {
  fittedColumns,
  NARROWEST_COLUMN,
  widthForWords,
} from "../src/features/knowledge/document/editor/column-widths";
import {
  contrast,
  inkOf,
  luminance,
  surfaceOf,
} from "../src/features/knowledge/document/editor/colors";
import { matchFinder } from "../src/features/knowledge/document/editor/find-matches";
import { insertBlocks, lineAfter } from "../src/features/knowledge/document/editor/insert-blocks";
import { DEEPEST_LINE, fitsLimits } from "../src/features/knowledge/document/editor/limits";
import { headingsOf } from "../src/features/knowledge/document/editor/outline";
import {
  changedHunks,
  keepWaitingPictures,
  remoteChange,
} from "../src/features/knowledge/document/editor/remote";
import { documentExtensions } from "../src/features/knowledge/document/editor/schema";
import { changeTable, newTable } from "../src/features/knowledge/document/editor/table-commands";
import { moveUnitBy } from "../src/shared/editor/blocks";

const schema = getSchema(documentExtensions({ documentId: "d", mediaBase: "/media/" }));
const text = (value: string, ...ids: string[]) =>
  schema.text(
    value,
    ids.map((id) => schema.mark("comment", { id })),
  );
const line = (...content: (string | Node)[]) =>
  schema.node(
    "paragraph",
    null,
    content.map((one) => (typeof one === "string" ? text(one) : one)),
  );
const docOf = (...blocks: Node[]) => schema.node("doc", null, blocks);
const draftPlugin = commentExtension("d").config.addProseMirrorPlugins?.call({
  storage: {
    elements: new Map(),
    shown: null,
    hidden: new Set(),
    listeners: new Set(),
    cut: new Set(),
  },
} as never)[0];

function editorOn(doc: Node, from = 1, to = from) {
  const plugins = [history(), ...(draftPlugin ? [draftPlugin] : [])];
  const state = EditorState.create({ doc, plugins });
  const editor = {
    isDestroyed: false,
    state: state.apply(state.tr.setSelection(TextSelection.create(doc, from, to))),
    view: { dispatch: (tr: Transaction) => void (editor.state = editor.state.apply(tr)) },
  };
  return editor as typeof editor & Editor;
}
const marked = (doc: Node) =>
  commentRanges(doc).map(({ id, from, to }) => [id, doc.textBetween(from, to, "/")]);

describe("comments", () => {
  test("a draft is only a decoration until it is committed", () => {
    const editor = editorOn(docOf(line("satu dua tiga")), 5, 10);
    expect(startDraft(editor)).toEqual({ anchor: "dua" });
    expect(commentRanges(editor.state.doc)).toEqual([]);
    editor.view.dispatch(editor.state.tr.insertText("nol ", 1));
    expect(commitDraft(editor, "k1")).toBe(true);
    expect(marked(editor.state.doc)).toEqual([["k1", "dua"]]);
    expect(draftKey.getState(editor.state)?.passage).toBeNull();
  });

  test("a draft whose text is gone or an unsafe id is not committed", () => {
    const editor = editorOn(docOf(line("satu dua tiga")), 6, 9);
    startDraft(editor);
    expect(commitDraft(editor, "__proto__")).toBe(false);
    editor.view.dispatch(editor.state.tr.delete(5, 10));
    expect(commitDraft(editor, "k1")).toBe(false);
    cancelDraft(editor);
    expect(startDraft(editorOn(docOf(line("satu"))))).toBeNull();
  });

  test("undo does not take a committed comment away", () => {
    const editor = editorOn(docOf(line("satu dua")), 6, 9);
    editor.view.dispatch(editor.state.tr.insertText("!", 9));
    const { tr } = editor.state;
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, 6, 9)));
    startDraft(editor);
    commitDraft(editor, "k1");
    undo(editor.state, editor.view.dispatch);
    expect(marked(editor.state.doc)).toEqual([["k1", "dua"]]);
  });

  test("typing at an edge stays outside and typing inside stays inside", () => {
    const doc = docOf(line("a ", text("tengah", "k1"), " b"));
    const typed = (pos: number) => marked(editorOn(doc, pos).state.tr.insertText("X", pos).doc);
    expect(typed(3)).toEqual([["k1", "tengah"]]);
    expect(typed(9)).toEqual([["k1", "tengah"]]);
    expect(typed(5)).toEqual([["k1", "teXngah"]]);
  });

  test("overlapping comments keep their own ranges and are removed one by one", () => {
    const editor = editorOn(docOf(line(text("a", "x"), text("b", "x", "y"), text("c", "y"))));
    expect(marked(editor.state.doc)).toEqual([
      ["x", "ab"],
      ["y", "bc"],
    ]);
    removeComment(editor, "x");
    expect(marked(editor.state.doc)).toEqual([["y", "bc"]]);
  });

  test("moving a block keeps its comment", () => {
    const { state } = editorOn(docOf(line(text("satu", "k1")), line("dua")));
    const unit = blockAtCaret(state);
    const tr = unit && moveUnitBy(state, unit, 1);
    expect(tr?.doc.toString()).toBe('doc(paragraph("dua"), paragraph(comment("satu")))');
    expect(tr?.selection.from).toBe(6);
  });

  test("a pasted copy loses only the comments the document already has", () => {
    const slice = new Slice(docOf(line(text("a", "x"), text("b", "y"))).content, 1, 1);
    const kept = keepComments(slice, (id) => id === "y");
    expect([...commentIdsIn(kept.content)]).toEqual(["y"]);
    expect([kept.openStart, kept.openEnd]).toEqual([1, 1]);
  });
});

describe("remote changes", () => {
  const apply = (state: EditorState, target: Node) => {
    const { now } = remoteChange(state, target, false);
    return now ? state.apply(now) : state;
  };

  test("replaces only the blocks and characters that differ", () => {
    const before = docOf(line("satu"), line("dua"), line("tiga"));
    const target = docOf(line("satu"), line("dua belas"), line("baru"), line("tiga"));
    expect(changedHunks(before, target)).toHaveLength(1);
    const next = apply(editorOn(before).state, target);
    expect(next.doc.eq(target)).toBe(true);
    expect(next.doc.child(0)).toBe(before.child(0));
    expect(next.doc.child(3)).toBe(before.child(2));
  });

  test("keeps the caret in its text while text before it changes", () => {
    const before = docOf(line("pembuka"), line("halo dunia"));
    const target = docOf(line("pembuka yang lebih panjang"), line("baris"), line("halo dunia"));
    const next = apply(editorOn(before, 14).state, target);
    expect(next.selection.$from.parent.textContent).toBe("halo dunia");
    expect(next.selection.$from.parentOffset).toBe(4);
  });

  test("undo takes back only what this person typed", () => {
    const editor = editorOn(docOf(line("satu"), line("dua")));
    editor.view.dispatch(editor.state.tr.insertText("X", 1));
    editor.state = apply(editor.state, docOf(line("Xsatu"), line("dua dari jauh")));
    undo(editor.state, editor.view.dispatch);
    expect(editor.state.doc.toString()).toBe('doc(paragraph("satu"), paragraph("dua dari jauh"))');
  });

  test("the block being composed waits and the rest is applied", () => {
    const { state } = editorOn(docOf(line("satu"), line("dua")), 3);
    const target = docOf(line("satu!"), line("dua!"));
    const { now, later } = remoteChange(state, target, true);
    const during = now ? state.apply(now) : state;
    expect(during.doc.toString()).toBe('doc(paragraph("satu"), paragraph("dua!"))');
    const tr = during.tr;
    later.forEach((step) => tr.step(step));
    expect(tr.doc.eq(target)).toBe(true);
  });

  test("a picture still being uploaded survives", () => {
    const waiting = schema.node("image", { source: "file:1" });
    const { state } = editorOn(docOf(line("satu"), waiting, line("dua")));
    const target = docOf(line("satu"), line("dua"), line("tiga"));
    const { now } = remoteChange(state, target, false);
    const doc = now ? keepWaitingPictures(state, now).doc : state.doc;
    const kinds = Array.from({ length: doc.childCount }, (_, i) => doc.child(i).type.name);
    expect(kinds.filter((kind) => kind === "image")).toHaveLength(1);
    expect(doc.textContent).toBe("satuduatiga");
  });

  test("entirely different content is applied", () => {
    const target = docOf(newTable(schema, 2, 2), line("akhir"));
    expect(apply(editorOn(docOf(line("satu"))).state, target).doc.eq(target)).toBe(true);
  });
});

describe("blocks and tables", () => {
  test("a blank line is replaced, text is kept and a table leaves the list", () => {
    const rule = schema.node("horizontalRule");
    const blank = editorOn(docOf(line())).state.tr;
    lineAfter(blank, insertBlocks(blank, [rule]) + 1);
    expect(blank.doc.toString()).toBe("doc(horizontalRule, paragraph)");
    const list = schema.node("bulletList", null, [schema.node("listItem", null, [line("isi")])]);
    const { tr } = editorOn(docOf(list), 4).state;
    insertBlocks(tr, [newTable(schema, 1, 1)], { topOnly: true });
    expect(tr.doc.childCount).toBe(2);
    expect(tr.doc.child(1).type.name).toBe("table");
  });

  test("deleting the last row deletes the table and too many columns are refused", () => {
    const one = editorOn(docOf(newTable(schema, 1, 63), line("x")), 4);
    expect(changeTable(one.state, "right")).toBe(false);
    changeTable(one.state, "row", one.view.dispatch);
    expect(one.state.doc.toString()).toBe('doc(paragraph("x"))');
  });

  test("a block at the edge does not move further", () => {
    const { state } = editorOn(docOf(line("satu"), line("dua")));
    const unit = blockAtCaret(state);
    expect(unit && moveUnitBy(state, unit, -1)).toBeNull();
  });
});

test("limits refuse content the server would reject", () => {
  const doc = docOf(line("isi"));
  expect(fitsLimits(doc, docOf(line("isi")).content, 1)).toBe(true);
  expect(fitsLimits(doc, docOf(newTable(schema, 1, 64)).content, 1)).toBe(false);
  let deep = line("dalam");
  for (let i = 0; i < DEEPEST_LINE; i++) deep = schema.node("blockquote", null, [deep]);
  expect(fitsLimits(doc, docOf(deep).content, 1)).toBe(false);
});

test("finds words across case, spaces and marks", () => {
  const doc = docOf(line("Rapat ", text("Kerja", "k"), " rapat\u00a0kerja"), line("a.b"));
  expect(matchFinder("rapat kerja")(doc)).toEqual([
    { from: 1, to: 12 },
    { from: 13, to: 24 },
  ]);
  expect(matchFinder(".")(doc)).toHaveLength(1);
  expect(matchFinder("  ")(doc)).toEqual([]);
});

test("the outline lists headings that have text", () => {
  const heading = (level: number, value: string) =>
    schema.node("heading", { level }, value === "" ? [] : [text(value)]);
  const doc = docOf(heading(1, "Satu"), line("x"), heading(2, ""), heading(3, "Tiga"));
  expect(headingsOf(doc)).toEqual([
    { pos: 0, level: 1, text: "Satu" },
    { pos: 11, level: 3, text: "Tiga" },
  ]);
});

test("colours from Word stay readable in both themes", () => {
  const steps = ["00", "40", "80", "c0", "ff"];
  const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
  const lightText = "#fafafa";
  for (const color of colors) {
    const { onLight, onDark } = inkOf(color);
    const { kind, text: ink, darkFill } = surfaceOf(color);
    expect(contrast(color, ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(darkFill, lightText)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(onLight, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(onDark, "#0a0a0a")).toBeGreaterThanOrEqual(4.5);
    for (const other of ["#c00000", "#ffff00", "#000080", "#808080"]) {
      const inks = inkOf(other);
      expect(contrast(darkFill, inks.onDark)).toBeGreaterThanOrEqual(4.5);
      if (kind === "light") expect(contrast(color, inks.onLight)).toBeGreaterThanOrEqual(4.5);
      if (kind === "dark") expect(contrast(color, inks.onDark)).toBeGreaterThanOrEqual(4.5);
      if (kind === "mid") expect(luminance(color)).toBeGreaterThan(0.05);
    }
  }
});

describe("table columns", () => {
  const sum = (widths: number[]) => Math.round(widths.reduce((all, width) => all + width, 0));

  test("keep their widths while there is room", () => {
    expect(fittedColumns([200, 100, 300], 640)).toEqual([200, 100, 300]);
  });

  test("shrink to the room and leave narrow columns alone", () => {
    const widths = fittedColumns([40, 200, 400], 300);
    expect(widths[0]).toBe(40);
    expect(sum(widths)).toBe(300);
    expect(Math.min(...widths.slice(1))).toBeGreaterThanOrEqual(NARROWEST_COLUMN);
  });

  test("stop at the narrowest column", () => {
    expect(fittedColumns([200, 200, 200], 100)).toEqual(Array(3).fill(NARROWEST_COLUMN));
    expect(fittedColumns([0, 0, 0], 100)).toEqual(Array(3).fill(NARROWEST_COLUMN));
  });

  test("are wide enough for their words and the table grows past the room", () => {
    const words = ["Koordinasi pengiriman undangan", "1", ""].map(widthForWords);
    const widths = fittedColumns(Array(14).fill(40), 640, Array(14).fill(words[0]));
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(110);
    expect(sum(widths)).toBeGreaterThan(640);
    expect(fittedColumns([40, 300], 640, [words[1] ?? 0, 0])).toEqual([40, 300]);
    expect(words[2]).toBe(0);
    expect(widthForWords("x".repeat(400))).toBeLessThan(200);
  });

  test("share what is left between columns without a width", () => {
    expect(fittedColumns([100, 0, 0], 500)).toEqual([100, 200, 200]);
    expect(sum(fittedColumns([600, 0], 400))).toBe(400);
  });
});
