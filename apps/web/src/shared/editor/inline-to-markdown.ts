import type { Node } from "@tiptap/pm/model";
import type { Link, Literal, PhrasingContent, Text } from "mdast";

import { mentionToken } from "@/shared/editor/mention-tokens";

export interface MentionNode extends Literal {
  type: "mention";
}

declare module "mdast" {
  interface PhrasingContentMap {
    mention: MentionNode;
  }
  interface RootContentMap {
    mention: MentionNode;
  }
}

type Item = {
  kind: "text" | "mention" | "soft" | "break";
  text: string;
  marks: Node["marks"];
};
const isWritten = (item: Item | undefined) => item?.kind === "text" || item?.kind === "mention";

export const controlChars = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
const bareUrl =
  /(?<![\w/@.:-])(?:https?:\/\/|www\.)[^\s<>]+|(?<![\w/@.:+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z][a-z0-9]*(?![\w@-])/gi;
export const literalUrl =
  /^(?:(?:https?:\/\/|www\.)[\w-]+(?:\.[\w-]+)*(?:[/?#:][\w./?#:%&=+@,;~$!'-]*)?|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)$/i;
export const literalEnd = /[\w/=#%+-]$/;

function flatten(parent: Node): Item[] {
  const items: Item[] = [];
  parent.forEach((child) => {
    const marks = child.marks.filter((m) => m.type.name !== "softBreak");
    if (child.type.name === "hardBreak") return items.push({ kind: "break", text: "", marks });
    if (child.type.name === "mention") {
      return items.push({
        kind: "mention",
        text: mentionToken(String(child.attrs["id"])),
        marks: marks.filter((m) => m.type.name !== "code"),
      });
    }
    const text = (child.text ?? "").replaceAll(controlChars, "");
    if (marks.length < child.marks.length && text.trim() === "") {
      return items.push({ kind: "soft", text: "\n", marks });
    }
    return items.push({ kind: "text", text: text.replaceAll("\n", " "), marks });
  });
  return items;
}

function trimLines(items: readonly Item[]): Item[] {
  const forward: Item[] = [];
  let lineStart = true;
  for (const item of items) {
    if (item.kind === "mention") {
      forward.push(item);
      lineStart = false;
    } else if (item.kind === "text") {
      const text = lineStart ? item.text.replace(/^[ \t]+/, "") : item.text;
      if (text === "") continue;
      forward.push({ ...item, text });
      lineStart = false;
    } else if (item.kind === "soft") {
      if (!lineStart) forward.push(item);
      lineStart = true;
    } else {
      if (forward.length === 0) continue;
      if (forward.at(-1)?.kind === "soft") forward.pop();
      forward.push(item);
      lineStart = true;
    }
  }
  const result: Item[] = [];
  for (const item of forward.reverse()) {
    const next = result.at(-1);
    if (item.kind === "mention") {
      result.push(item);
    } else if (item.kind === "text") {
      const lineEnds = !isWritten(next);
      const text = lineEnds ? item.text.replace(/[ \t]+$/, "") : item.text;
      if (text !== "") result.push({ ...item, text });
    } else if (next && !(item.kind === "soft" && !isWritten(next))) {
      result.push(item);
    }
  }
  return result.reverse();
}

function trimUrl(raw: string): string {
  let url = raw.replace(/[?!.,:*_~'";]+$/, "");
  while (url.endsWith(")") && url.split(")").length > url.split("(").length) {
    url = url.slice(0, -1).replace(/[?!.,:*_~'";]+$/, "");
  }
  return url;
}

export function hrefOf(raw: string): string {
  if (/^https?:/i.test(raw)) return raw;
  return /^www\./i.test(raw) ? `http://${raw}` : `mailto:${raw}`;
}

function linkBareUrls(value: string): PhrasingContent[] {
  const result: PhrasingContent[] = [];
  let from = 0;
  for (const match of value.matchAll(bareUrl)) {
    const raw = trimUrl(match[0]);
    if (!literalUrl.test(raw)) continue;
    if (match.index > from) result.push({ type: "text", value: value.slice(from, match.index) });
    result.push({ type: "link", url: hrefOf(raw), children: [{ type: "text", value: raw }] });
    from = match.index + raw.length;
  }
  if (from < value.length) result.push({ type: "text", value: value.slice(from) });
  return result;
}

function mergeText(nodes: readonly PhrasingContent[]): PhrasingContent[] {
  const result: PhrasingContent[] = [];
  for (const node of nodes) {
    const last = result.at(-1);
    if (node.type === "text" && last?.type === "text") {
      result[result.length - 1] = { type: "text", value: last.value + node.value };
    } else {
      result.push(node);
    }
  }
  return result;
}

function hoistSpace(
  children: PhrasingContent[],
  wrap: (inner: PhrasingContent[]) => PhrasingContent,
): PhrasingContent[] {
  const inner = [...children];
  const before: PhrasingContent[] = [];
  const after: PhrasingContent[] = [];
  const take = (side: "start" | "end"): boolean => {
    const node = side === "start" ? inner[0] : inner.at(-1);
    if (!node) return false;
    const drop = () => (side === "start" ? inner.shift() : inner.pop());
    const keep = (n: PhrasingContent) => (side === "start" ? before.push(n) : after.unshift(n));
    if (node.type === "break") {
      drop();
      keep(node);
      return true;
    }
    if (node.type !== "text") return false;
    const space = (side === "start" ? /^\s+/ : /\s+$/).exec(node.value)?.[0];
    if (!space) return false;
    drop();
    keep({ type: "text", value: space });
    const rest =
      side === "start" ? node.value.slice(space.length) : node.value.slice(0, -space.length);
    if (rest === "") return true;
    const text: Text = { type: "text", value: rest };
    if (side === "start") inner.unshift(text);
    else inner.push(text);
    return true;
  };
  while (take("start"));
  while (take("end"));
  return [...before, ...(inner.length > 0 ? [wrap(inner)] : []), ...after];
}

const markOrder = ["link", "bold", "italic", "strike", "code"];

function runLength(items: readonly Item[], from: number, mark: Node["marks"][number]): number {
  let end = from;
  while (end < items.length && items[end]?.marks.some((m) => m.eq(mark))) end++;
  return end - from;
}

function nest(items: readonly Item[], inLink = false): PhrasingContent[] {
  const result: PhrasingContent[] = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i];
    if (!item) break;
    const [mark] = item.marks
      .map((m) => ({
        mark: m,
        length: m.type.name === "code" ? 0 : runLength(items, i, m),
        order: markOrder.indexOf(m.type.name),
      }))
      .sort((a, b) => b.length - a.length || a.order - b.order);
    if (!mark) {
      if (item.kind === "break") result.push({ type: "break" });
      else if (item.kind === "mention") result.push({ type: "mention", value: item.text });
      else if (inLink) result.push({ type: "text", value: item.text });
      else result.push(...linkBareUrls(item.text));
      i++;
      continue;
    }
    const length = runLength(items, i, mark.mark);
    const run = items
      .slice(i, i + length)
      .map((r) => ({ ...r, marks: r.marks.filter((m) => !m.eq(mark.mark)) }));
    i += length;
    const name = mark.mark.type.name;
    if (name === "code") {
      const value = run.map((r) => (r.kind === "text" ? r.text : " ")).join("");
      result.push({ type: "inlineCode", value });
      continue;
    }
    const children = nest(run, inLink || name === "link");
    if (name === "link") {
      const attrs = mark.mark.attrs as { href: string; title: string | null };
      result.push(
        ...hoistSpace(children, (inner) => ({
          type: "link",
          url: attrs.href,
          ...(attrs.title ? { title: attrs.title } : {}),
          children: mergeText(inner) as Link["children"],
        })),
      );
      continue;
    }
    const type = name === "bold" ? "strong" : name === "italic" ? "emphasis" : "delete";
    result.push(...hoistSpace(children, (inner) => ({ type, children: mergeText(inner) })));
  }
  return mergeText(result);
}

export function phrasing(node: Node): PhrasingContent[] {
  return nest(trimLines(flatten(node)));
}

export function headingPhrasing(node: Node, level: number): PhrasingContent[] {
  const items = trimLines(flatten(node));
  if (level < 3) return nest(items);
  return nest(items.map((i) => (isWritten(i) ? i : { ...i, kind: "text", text: " " })));
}

export function isEmptyParagraph(node: Node): boolean {
  return node.type.name === "paragraph" && trimLines(flatten(node)).length === 0;
}
