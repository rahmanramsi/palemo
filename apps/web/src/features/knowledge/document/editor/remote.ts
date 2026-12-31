import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Mapping, type Step } from "@tiptap/pm/transform";

export type Hunk = { from: number; to: number; next: Node[]; before: Node[] };

const MOST_COMPARISONS = 1_000_000;

function childrenOf(doc: Node): Node[] {
  return Array.from({ length: doc.childCount }, (_, i) => doc.child(i));
}

function keptPairs(before: readonly Node[], next: readonly Node[]): [number, number][] {
  if (before.length * next.length > MOST_COMPARISONS || !before.length || !next.length) return [];
  const width = next.length + 1;
  const best = new Uint16Array((before.length + 1) * width);
  const same = new Uint8Array(before.length * next.length);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      const isSame = (before[i] as Node).eq(next[j] as Node);
      same[i * next.length + j] = Number(isSame);
      best[i * width + j] = isSame
        ? (best[(i + 1) * width + j + 1] ?? 0) + 1
        : Math.max(best[(i + 1) * width + j] ?? 0, best[i * width + j + 1] ?? 0);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < before.length && j < next.length;) {
    if (same[i * next.length + j]) pairs.push([i++, j++]);
    else if ((best[(i + 1) * width + j] ?? 0) >= (best[i * width + j + 1] ?? 0)) i++;
    else j++;
  }
  return pairs;
}

function oneByOne(hunk: Hunk): Hunk[] {
  if (hunk.before.length !== hunk.next.length) return [hunk];
  let from = hunk.from;
  return hunk.before.map((node, i) => {
    const to = from + node.nodeSize;
    const own = { from, to, before: [node], next: hunk.next.slice(i, i + 1) };
    from = to;
    return own;
  });
}

export function changedHunks(doc: Node, target: Node): Hunk[] {
  const before = childrenOf(doc);
  const next = childrenOf(target);
  let head = 0;
  while (head < before.length && head < next.length && before[head]?.eq(next[head] as Node)) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < next.length - head &&
    before.at(-1 - tail)?.eq(next.at(-1 - tail) as Node)
  ) {
    tail++;
  }
  const middle = before.slice(head, before.length - tail);
  const nextMiddle = next.slice(head, next.length - tail);
  const starts: number[] = [];
  let at = 0;
  for (const node of before) {
    starts.push(at);
    at += node.nodeSize;
  }
  starts.push(at);
  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  const ends: [number, number] = [middle.length, nextMiddle.length];
  for (const [keptBefore, keptNext] of [...keptPairs(middle, nextMiddle), ends]) {
    if (keptBefore > i || keptNext > j) {
      hunks.push(
        ...oneByOne({
          from: starts[head + i] ?? at,
          to: starts[head + keptBefore] ?? at,
          before: middle.slice(i, keptBefore),
          next: nextMiddle.slice(j, keptNext),
        }),
      );
    }
    i = keptBefore + 1;
    j = keptNext + 1;
  }
  return hunks;
}

function replaceBlock(tr: Transaction, pos: number, node: Node, next: Node) {
  const from = node.content.findDiffStart(next.content);
  const end = node.content.findDiffEnd(next.content);
  if (!node.sameMarkup(next) || from === null || !end) {
    tr.replaceWith(pos, pos + node.nodeSize, next);
    return;
  }
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  tr.replace(pos + 1 + from, pos + 1 + end.a + overlap, next.slice(from, end.b + overlap));
}

function applyHunk(tr: Transaction, { from, to, before, next }: Hunk) {
  if (before.length !== next.length) {
    if (next.length === 0) tr.delete(from, to);
    else tr.replaceWith(from, to, next);
    return;
  }
  let pos = to;
  for (let i = before.length - 1; i >= 0; i--) {
    const node = before[i] as Node;
    pos -= node.nodeSize;
    replaceBlock(tr, pos, node, next[i] as Node);
  }
}

function applied(state: EditorState, hunks: readonly Hunk[]): Transaction {
  const tr = state.tr.setMeta("addToHistory", false).setMeta("preventUpdate", true);
  hunks.toReversed().forEach((hunk) => applyHunk(tr, hunk));
  return tr;
}

function holds({ from, to }: Hunk, $pos: ResolvedPos): boolean {
  return $pos.pos > from && $pos.pos < to;
}

export type Remote = {
  now: Transaction | null;
  later: readonly Step[];
};

export function remoteChange(state: EditorState, target: Node, isComposing: boolean): Remote {
  const hunks = changedHunks(state.doc, target);
  const { $from } = state.selection;
  const waits = isComposing ? hunks.filter((hunk) => holds(hunk, $from)) : [];
  const ready = hunks.filter((hunk) => !waits.includes(hunk));
  const now = ready.length > 0 ? applied(state, ready) : null;
  if (waits.length === 0) return { now, later: [] };
  const { steps } = applied(state, waits);
  const later: Step[] = [];
  const mapping = new Mapping(now?.mapping.maps ?? []);
  for (const step of steps) {
    const moved = step.map(mapping);
    if (moved) later.push(moved);
  }
  return { now, later };
}

export function keepWaitingPictures(state: EditorState, tr: Transaction): Transaction {
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "image") return node.type.name !== "paragraph";
    if (node.attrs["name"] !== null) return false;
    const { pos: at, deleted } = tr.mapping.mapResult(pos, 1);
    if (!deleted && tr.doc.nodeAt(at)?.eq(node)) return false;
    const $at = tr.doc.resolve(at);
    tr.insert($at.depth === 0 ? at : $at.after(1), node);
    return false;
  });
  return tr;
}
