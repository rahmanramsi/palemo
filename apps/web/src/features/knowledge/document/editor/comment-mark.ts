import type { Editor } from "@tiptap/core";
import type { MarkType, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Transform } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type MarkViewConstructor } from "@tiptap/pm/view";

import type { KnowledgePassage } from "@/api/generated/model/knowledgePassage";
import { isCommentId } from "@/features/knowledge/document/editor/canonical";
import {
  commentIdsIn,
  commentRanges,
  keepComments,
} from "@/features/knowledge/document/editor/comment-ranges";
import { flatText, passageAt, rangesOf } from "@/features/knowledge/document/editor/passage";
import { isApple } from "@/features/knowledge/document/editor/platform";
import { commentMark } from "@/features/knowledge/document/editor/schema";

type Passage = { from: number; to: number };
export type WaitingComment = { id: string; passage: KnowledgePassage };
type DraftState = { passage: Passage | null; marked: DecorationSet };

export const draftKey = new PluginKey<DraftState>("commentDraft");

type Highlights = {
  elements: Map<string, Set<HTMLElement>>;
  shown: string | null;
  hidden: Set<string>;
  listeners: Set<(id: string) => void>;
  cut: Set<string>;
  waiting: readonly WaitingComment[];
  placed: Set<string>;
};

const highlightsOf = (editor: Editor): Highlights | undefined =>
  (editor.storage as unknown as { comment?: Highlights }).comment;

const newHighlights = (): Highlights => ({
  elements: new Map(),
  shown: null,
  hidden: new Set(),
  listeners: new Set(),
  cut: new Set(),
  waiting: [],
  placed: new Set(),
});

function commentType(state: EditorState): MarkType {
  return state.schema.marks["comment"] as MarkType;
}

function draftState(passage: Passage | null, doc: Node): DraftState {
  if (!passage || passage.from >= passage.to) return { passage: null, marked: DecorationSet.empty };
  const mark = Decoration.inline(passage.from, passage.to, { "data-comment-draft": "" });
  return { passage, marked: DecorationSet.create(doc, [mark]) };
}

function nextDraft(tr: Transaction, now: DraftState): DraftState {
  const asked = tr.getMeta(draftKey) as { passage: Passage | null } | undefined;
  if (asked) return draftState(asked.passage, tr.doc);
  if (!tr.docChanged || !now.passage) return now;
  const from = tr.mapping.map(now.passage.from, 1);
  const to = tr.mapping.map(now.passage.to, -1);
  return draftState({ from, to }, tr.doc);
}

function paint(highlights: Highlights, id: string, element: HTMLElement) {
  element.toggleAttribute("data-shown", highlights.shown === id);
  element.toggleAttribute("data-hidden", highlights.hidden.has(id));
}

function repaint(highlights: Highlights, id: string | null) {
  if (id === null) return;
  highlights.elements.get(id)?.forEach((element) => paint(highlights, id, element));
}

const highlightView =
  (highlights: Highlights): MarkViewConstructor =>
  (mark) => {
    const id = mark.attrs["id"] as string;
    const dom = document.createElement("span");
    dom.dataset["comment"] = id;
    paint(highlights, id, dom);
    const all = highlights.elements.get(id) ?? new Set();
    highlights.elements.set(id, all.add(dom));
    return {
      dom,
      ignoreMutation: (mutation) => mutation.type === "attributes",
      destroy: () => {
        all.delete(dom);
        if (all.size === 0 && highlights.elements.get(id) === all) highlights.elements.delete(id);
      },
    };
  };

export const commentExtension = (documentId: string) =>
  commentMark(documentId).extend<object, Highlights>({
    addStorage: newHighlights,
    addProseMirrorPlugins() {
      const highlights = this.storage;
      let isCopiedByDrag = false;
      const forgetCut = () => {
        highlights.cut.clear();
        return false;
      };
      return [
        new Plugin<DraftState>({
          key: draftKey,
          state: {
            init: () => ({ passage: null, marked: DecorationSet.empty }),
            apply: nextDraft,
          },
          props: {
            decorations: (state) => draftKey.getState(state)?.marked,
            handleDOMEvents: {
              copy: forgetCut,
              cut: (view) => {
                highlights.cut = commentIdsIn(view.state.selection.content().content);
                return false;
              },
              drop: (_view, event) => {
                isCopiedByDrag = isApple ? event.altKey : event.ctrlKey;
                return false;
              },
              click: (view, event) => {
                if (!view.state.selection.empty || !(event.target instanceof Element)) return false;
                const hit = event.target.closest<HTMLElement>("[data-comment]:not([data-hidden])");
                const id = hit?.dataset["comment"];
                if (id) highlights.listeners.forEach((listener) => listener(id));
                return false;
              },
            },
            transformPasted: (slice, view) => {
              if (view.dragging && !isCopiedByDrag) return slice;
              const present = commentIdsIn(view.state.doc);
              const kept = keepComments(slice, (id) => !present.has(id) || highlights.cut.has(id));
              highlights.cut.clear();
              return kept;
            },
          },
        }),
        new Plugin({
          props: { markViews: { comment: highlightView(highlights) } },
        }),
      ];
    },
  });

function passageOf(state: EditorState): Passage | null {
  const { from, to, empty } = state.selection;
  if (empty) return null;
  const type = commentType(state);
  let first: number | null = null;
  let last = to;
  state.doc.nodesBetween(from, to, (node, pos, parent) => {
    if (!node.isText || !parent?.type.allowsMarkType(type)) return;
    const start = Math.max(from, pos);
    const text = (node.text ?? "").slice(start - pos, to - pos);
    if (text.trim() === "") return;
    first ??= start + text.length - text.trimStart().length;
    last = start + text.trimEnd().length;
  });
  return first === null ? null : { from: first, to: last };
}

function anchorOf(doc: Node, { from, to }: Passage): string {
  return doc.textBetween(from, to, " ", " ").replace(/\s+/g, " ").trim();
}

export function startDraft(editor: Editor): { anchor: string } | null {
  const { state } = editor;
  const passage = passageOf(state);
  if (!passage) return null;
  editor.view.dispatch(state.tr.setMeta(draftKey, { passage }));
  return { anchor: anchorOf(state.doc, passage) };
}

export function cancelDraft(editor: Editor) {
  if (editor.isDestroyed || !draftKey.getState(editor.state)?.passage) return;
  editor.view.dispatch(editor.state.tr.setMeta(draftKey, { passage: null }));
}

export function commitDraft(editor: Editor, id: string): boolean {
  if (editor.isDestroyed || !isCommentId(id)) return false;
  const { state } = editor;
  const passage = draftKey.getState(state)?.passage;
  if (!passage || anchorOf(state.doc, passage) === "") return false;
  const tr = state.tr
    .addMark(passage.from, passage.to, commentType(state).create({ id }))
    .setMeta(draftKey, { passage: null })
    .setMeta("addToHistory", false);
  if (!tr.docChanged) return false;
  editor.view.dispatch(tr);
  return true;
}

export function draftPassage(editor: Editor): KnowledgePassage | null {
  if (editor.isDestroyed) return null;
  const passage = draftKey.getState(editor.state)?.passage;
  return passage ? passageAt(editor.state.doc, passage) : null;
}

export function markWaiting(tr: Transform, waiting: readonly WaitingComment[]): string[] {
  const present = commentIdsIn(tr.doc);
  const missing = waiting.filter(({ id }) => isCommentId(id) && !present.has(id));
  if (missing.length === 0) return [];
  const type = tr.doc.type.schema.marks["comment"] as MarkType;
  const flat = flatText(tr.doc);
  return missing.flatMap(({ id, passage }) => {
    const ranges = rangesOf(flat, passage);
    const steps = tr.steps.length;
    for (const { from, to } of ranges) tr.addMark(from, to, type.create({ id }));
    return tr.steps.length > steps ? [id] : [];
  });
}

export function placeWaitingComments(editor: Editor) {
  const highlights = highlightsOf(editor);
  if (!highlights || editor.isDestroyed || editor.view.composing) return;
  const tr = editor.state.tr.setMeta("addToHistory", false).setMeta("preventUpdate", true);
  const waiting = highlights.waiting.filter(({ id }) => !highlights.placed.has(id));
  for (const id of markWaiting(tr, waiting)) highlights.placed.add(id);
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function setWaitingComments(editor: Editor, waiting: readonly WaitingComment[]) {
  const highlights = highlightsOf(editor);
  if (!highlights) return;
  highlights.waiting = waiting;
  placeWaitingComments(editor);
}

export function withWaitingComments(editor: Editor, doc: Node): Node {
  const highlights = highlightsOf(editor);
  if (!highlights || highlights.waiting.length === 0) return doc;
  const tr = new Transform(doc);
  for (const id of markWaiting(tr, highlights.waiting)) highlights.placed.add(id);
  return tr.doc;
}

export function removeComment(editor: Editor, id: string, { silent = false } = {}) {
  if (editor.isDestroyed) return;
  const { state } = editor;
  const mark = commentType(state).create({ id });
  const tr = state.tr.setMeta("addToHistory", false);
  if (silent) tr.setMeta("preventUpdate", true);
  for (const range of commentRanges(state.doc)) {
    if (range.id === id) tr.removeMark(range.from, range.to, mark);
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function commentIds(editor: Editor): Set<string> {
  return commentIdsIn(editor.state.doc);
}

export function commentAtCaret(editor: Editor): string | null {
  const { $from } = editor.state.selection;
  const mark = $from.marks().find((one) => one.type.name === "comment");
  return (mark?.attrs["id"] as string | undefined) ?? null;
}

function elementsOf(editor: Editor, id: string): HTMLElement[] {
  if (editor.isDestroyed) return [];
  if (id === "draft")
    return [...editor.view.dom.querySelectorAll<HTMLElement>("[data-comment-draft]")];
  return [...(highlightsOf(editor)?.elements.get(id) ?? [])].filter((one) => one.isConnected);
}

export function commentTop(editor: Editor, id: string): number | null {
  const tops = elementsOf(editor, id).map((element) => element.getBoundingClientRect().top);
  if (tops.length === 0) return null;
  return Math.min(...tops) - editor.view.dom.getBoundingClientRect().top;
}

export function setShownComment(editor: Editor, id: string | null) {
  const highlights = highlightsOf(editor);
  if (!highlights || highlights.shown === id) return;
  const before = highlights.shown;
  highlights.shown = id;
  repaint(highlights, before);
  repaint(highlights, id);
}

export function setHiddenComments(editor: Editor, ids: Iterable<string>) {
  const highlights = highlightsOf(editor);
  if (!highlights) return;
  const before = highlights.hidden;
  highlights.hidden = new Set(ids);
  for (const id of new Set([...before, ...highlights.hidden])) repaint(highlights, id);
}

export function goToComment(editor: Editor, id: string): boolean {
  const [first] = elementsOf(editor, id).toSorted((a, b) =>
    a.compareDocumentPosition(b) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
  first?.scrollIntoView({ block: "center" });
  setShownComment(editor, id);
  return first !== undefined;
}

export function onCommentClick(editor: Editor, listener: (id: string) => void): () => void {
  const listeners = highlightsOf(editor)?.listeners;
  listeners?.add(listener);
  return () => listeners?.delete(listener);
}
