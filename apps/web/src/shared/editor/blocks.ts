import type { Node } from "@tiptap/pm/model";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export type Unit = { pos: number; index: number; parentPos: number; parent: Node; node: Node };

const lists = new Set(["bulletList", "orderedList", "taskList"]);
const unitParents = new Set(["doc", "callout", "detailsContent", ...lists]);

export function unitOf(doc: Node, pos: number): Unit | null {
  const $pos = doc.resolve(pos);
  const node = $pos.nodeAfter;
  if (!node) return null;
  return {
    pos,
    index: $pos.index(),
    parentPos: $pos.depth === 0 ? -1 : $pos.before(),
    parent: $pos.parent,
    node,
  };
}

export function unitAtSelection({
  doc,
  selection,
}: Pick<EditorState, "doc" | "selection">): Unit | null {
  if (selection instanceof NodeSelection && selection.node.isBlock)
    return unitOf(doc, selection.from);
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const parent = $from.node(depth - 1).type.name;
    if (unitParents.has(parent) && !lists.has($from.node(depth).type.name)) {
      return unitOf(doc, $from.before(depth));
    }
  }
  return doc.childCount > 0 ? unitOf(doc, 0) : null;
}

function rectOf(view: EditorView, pos: number): DOMRect | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  return rect.height > 0 ? rect : null;
}

export function unitAtY(view: EditorView, y: number): Unit | null {
  let found: number | null = null;
  const visit = (parent: Node, start: number) => {
    const holdsUnits = unitParents.has(parent.type.name);
    let closest: { pos: number; node: Node; distance: number } | null = null;
    parent.forEach((node, offset) => {
      const pos = start + offset;
      const rect = rectOf(view, pos);
      if (!rect) return;
      const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
      const inside = distance === 0;
      if (!inside && parent.type.name !== "doc") return;
      if (!closest || distance < closest.distance) closest = { pos, node, distance };
    });
    if (!closest) return;
    const { pos, node } = closest as { pos: number; node: Node };
    if (holdsUnits && !lists.has(node.type.name)) found = pos;
    if (node.isTextblock || node.isLeaf) return;
    visit(node, pos + 1);
  };
  visit(view.state.doc, 0);
  return found === null ? null : unitOf(view.state.doc, found);
}

export function firstLineTop(view: EditorView, unit: Unit): { top: number; height: number } | null {
  const rect = rectOf(view, unit.pos);
  if (!rect) return null;
  const dom = view.nodeDOM(unit.pos) as HTMLElement;
  const line = Number.parseFloat(getComputedStyle(dom).lineHeight);
  const height = Number.isFinite(line) ? Math.min(line, rect.height) : rect.height;
  const padding = Number.parseFloat(getComputedStyle(dom).paddingTop) || 0;
  return { top: rect.top + padding, height: unit.node.isLeaf ? rect.height : height };
}

export function siblingRects(view: EditorView, unit: Unit): DOMRect[] {
  const rects: DOMRect[] = [];
  const start = unit.parentPos + 1;
  unit.parent.forEach((_node, offset) => {
    rects.push(rectOf(view, start + offset) ?? new DOMRect());
  });
  return rects;
}

export function dropIndexAt(rects: readonly DOMRect[], y: number): number {
  const index = rects.findIndex((rect) => rect.height > 0 && y < rect.top + rect.height / 2);
  return index === -1 ? rects.length : index;
}

export function moveUnit(state: EditorState, unit: Unit, to: number): Transaction | null {
  if (to === unit.index || to === unit.index + 1 || to < 0 || to > unit.parent.childCount) {
    return null;
  }
  const { selection } = state;
  const caret = selection.from - unit.pos;
  const holdsCaret = caret > 0 && caret < unit.node.nodeSize;
  let target = unit.parentPos + 1;
  for (let i = 0; i < to; i++) target += unit.parent.child(i).nodeSize;
  const tr = state.tr.delete(unit.pos, unit.pos + unit.node.nodeSize);
  const at = to > unit.index ? target - unit.node.nodeSize : target;
  tr.insert(at, unit.node);
  if (holdsCaret) tr.setSelection(TextSelection.near(tr.doc.resolve(at + caret)));
  else tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
  return tr.scrollIntoView();
}

export function moveUnitBy(state: EditorState, unit: Unit, step: -1 | 1): Transaction | null {
  return moveUnit(state, unit, step === -1 ? unit.index - 1 : unit.index + 2);
}

export function deleteUnit(state: EditorState, unit: Unit): Transaction {
  const { schema } = state;
  const alone = unit.parent.childCount === 1;
  if (!alone) {
    const tr = state.tr.delete(unit.pos, unit.pos + unit.node.nodeSize);
    return tr.setSelection(
      Selection.near(tr.doc.resolve(Math.min(unit.pos, tr.doc.content.size)), -1),
    );
  }
  const inList = lists.has(unit.parent.type.name);
  const from = inList ? unit.parentPos : unit.pos;
  const to = from + (inList ? unit.parent.nodeSize : unit.node.nodeSize);
  const paragraph = schema.nodes["paragraph"]?.create();
  const tr = paragraph ? state.tr.replaceWith(from, to, paragraph) : state.tr.delete(from, to);
  return tr.setSelection(Selection.near(tr.doc.resolve(from + 1)));
}

export function insertAfterUnit(state: EditorState, unit: Unit): Transaction {
  const { schema, doc } = state;
  let end = unit.pos + unit.node.nodeSize;
  if (unit.node.type.name === "paragraph" && unit.node.content.size === 0) {
    const tr = state.tr.setSelection(TextSelection.create(doc, unit.pos + 1));
    return tr.insertText("/").scrollIntoView();
  }
  const $pos = doc.resolve(unit.pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (lists.has($pos.node(depth).type.name) || $pos.node(depth).type.name.endsWith("Item")) {
      end = $pos.after(depth);
    } else break;
  }
  const paragraph = schema.nodes["paragraph"]?.create(null, schema.text("/"));
  const tr = state.tr;
  if (paragraph) tr.insert(end, paragraph);
  return tr.setSelection(TextSelection.create(tr.doc, end + 2)).scrollIntoView();
}
