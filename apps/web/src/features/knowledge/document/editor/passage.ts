import type { Node } from "@tiptap/pm/model";

import type { KnowledgePassage } from "@/api/generated/model/knowledgePassage";

const LONGEST_EXACT = 1000;
const LONGEST_CONTEXT = 64;
const ENOUGH_CONTEXT = 8;
const MOST_PLACES = 10_000;

type Piece = { at: number; pos: number; length: number };
export type FlatText = { text: string; pieces: readonly Piece[] };
export type Range = { from: number; to: number };

export function flatText(doc: Node): FlatText {
  const pieces: Piece[] = [];
  let text = "";
  let isStarted = false;
  doc.descendants((node, pos) => {
    if (node.isTextblock && node.childCount > 0) {
      if (isStarted) text += "\n";
      isStarted = true;
    }
    const own = node.isText ? (node.text ?? "") : node.type.name === "hardBreak" ? "\n" : "";
    if (own === "") return;
    pieces.push({ at: text.length, pos, length: own.length });
    text += own;
  });
  return { text, pieces };
}

const firstCharacters = (text: string, count: number) =>
  [...text.slice(0, count * 2)].slice(0, count).join("");
const lastCharacters = (text: string, count: number) =>
  [...text.slice(-count * 2)].slice(-count).join("");

export function passageAt(doc: Node, { from, to }: Range): KnowledgePassage | null {
  const { text, pieces } = flatText(doc);
  const first = pieces.find(({ pos, length }) => pos + length > from);
  const last = pieces.findLast(({ pos }) => pos < to);
  if (!first || !last) return null;
  const start = first.at + Math.max(0, from - first.pos);
  const end = last.at + Math.min(last.length, to - last.pos);
  const exact = firstCharacters(text.slice(start, end), LONGEST_EXACT);
  if (exact.trim() === "") return null;
  const prefix = lastCharacters(text.slice(0, start), LONGEST_CONTEXT);
  const suffix = firstCharacters(text.slice(start + exact.length), LONGEST_CONTEXT);
  const whole = prefix + exact + suffix;
  const own = start - prefix.length;
  let nth = 0;
  for (let at = text.indexOf(whole); at >= 0 && at < own; at = text.indexOf(whole, at + 1)) nth++;
  return { exact, prefix, suffix, nth };
}

function sameLength(a: string[], b: string[]): number {
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return same;
}

function startOf(text: string, { exact, prefix, suffix, nth }: KnowledgePassage): number | null {
  if (exact === "") return null;
  const whole = prefix + exact + suffix;
  let found = -1;
  for (let seen = 0; seen <= nth; seen++) {
    const next = text.indexOf(whole, found + 1);
    if (next < 0) break;
    found = next;
  }
  if (found >= 0) return found + prefix.length;
  const before = [...prefix].toReversed();
  const after = [...suffix];
  const needed = Math.min(ENOUGH_CONTEXT, before.length + after.length);
  let best = -1;
  let start: number | null = null;
  let at = text.indexOf(exact);
  for (let place = 0; at >= 0 && place < MOST_PLACES; place++) {
    const ahead = [...text.slice(Math.max(0, at - prefix.length), at)].toReversed();
    const end = at + exact.length;
    const behind = [...text.slice(end, end + suffix.length)];
    const score = sameLength(ahead, before) + sameLength(behind, after);
    if (score >= needed && score > best) {
      best = score;
      start = at;
    }
    at = text.indexOf(exact, at + 1);
  }
  return start;
}

export function rangesOf({ text, pieces }: FlatText, passage: KnowledgePassage): Range[] {
  const start = startOf(text, passage);
  if (start === null) return [];
  const end = start + passage.exact.length;
  return pieces
    .filter(({ at, length }) => at < end && at + length > start)
    .map(({ at, pos, length }) => ({
      from: pos + Math.max(0, start - at),
      to: pos + Math.min(length, end - at),
    }));
}
