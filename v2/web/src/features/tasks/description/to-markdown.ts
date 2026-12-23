import { Node } from "@tiptap/pm/model";
import type {
  BlockContent,
  Link,
  List,
  ListItem,
  PhrasingContent,
  Root,
  RootContent,
  Text,
} from "mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import {
  defaultHandlers,
  toMarkdown,
  type Handle,
  type Join,
  type Options,
} from "mdast-util-to-markdown";

import {
  openDescription,
  type OpenedDescription,
} from "@/features/tasks/description/from-markdown";
import { encodeSummary, type CalloutNode, type ToggleNode } from "@/shared/lib/markdown-blocks";

type Item = { kind: "text" | "soft" | "break"; text: string; marks: Node["marks"] };

const controlChars = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
const bareUrl =
  /(?<![\w/@.:-])(?:https?:\/\/|www\.)[^\s<>]+|(?<![\w/@.:+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z][a-z0-9]*(?![\w@-])/gi;
const literalUrl =
  /^(?:(?:https?:\/\/|www\.)[\w-]+(?:\.[\w-]+)*(?:[/?#:][\w./?#:%&=+@,;~$!'-]*)?|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)$/i;
const literalEnd = /[\w/=#%+-]$/;

function flatten(parent: Node): Item[] {
  const items: Item[] = [];
  parent.forEach((child) => {
    const marks = child.marks.filter((m) => m.type.name !== "softBreak");
    if (child.type.name === "hardBreak") return items.push({ kind: "break", text: "", marks });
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
    if (item.kind === "text") {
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
    if (item.kind === "text") {
      const lineEnds = !next || next.kind !== "text";
      const text = lineEnds ? item.text.replace(/[ \t]+$/, "") : item.text;
      if (text !== "") result.push({ ...item, text });
    } else if (next && !(item.kind === "soft" && next.kind !== "text")) {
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

function hrefOf(raw: string): string {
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

function phrasing(node: Node): PhrasingContent[] {
  return nest(trimLines(flatten(node)));
}

function headingPhrasing(node: Node, level: number): PhrasingContent[] {
  const items = trimLines(flatten(node));
  if (level < 3) return nest(items);
  return nest(items.map((i) => (i.kind === "text" ? i : { ...i, kind: "text", text: " " })));
}

function isEmptyParagraph(node: Node): boolean {
  return node.type.name === "paragraph" && trimLines(flatten(node)).length === 0;
}

function childrenOf(node: Node): Node[] {
  return Array.from({ length: node.childCount }, (_, i) => node.child(i));
}

function blocks(node: Node): RootContent[] {
  return childrenOf(node)
    .filter((child) => !isEmptyParagraph(child))
    .map(block);
}

function listItem(node: Node, spread: boolean): ListItem {
  const [first, ...rest] = childrenOf(node);
  const children = rest.filter((child) => !isEmptyParagraph(child)).map(block) as BlockContent[];
  const leads = first && (!isEmptyParagraph(first) || children.length > 0);
  return {
    type: "listItem",
    spread,
    checked: node.type.name === "taskItem" ? node.attrs.checked === true : null,
    children: leads || node.type.name === "taskItem" ? [paragraph(first), ...children] : children,
  };
}

function paragraph(node: Node | undefined): BlockContent {
  return { type: "paragraph", children: node ? phrasing(node) : [] };
}

function list(node: Node, ordered: boolean): List {
  const spread = node.attrs.loose === true;
  return {
    type: "list",
    ordered,
    spread,
    ...(ordered ? { start: node.attrs.start as number } : {}),
    children: childrenOf(node).map((item) => listItem(item, spread)),
  };
}

function block(node: Node): RootContent {
  switch (node.type.name) {
    case "heading": {
      const depth = node.attrs.level as 1 | 2 | 3 | 4 | 5 | 6;
      return { type: "heading", depth, children: headingPhrasing(node, depth) };
    }
    case "horizontalRule":
      return { type: "thematicBreak" };
    case "blockquote":
      return { type: "blockquote", children: blocks(node) as BlockContent[] };
    case "codeBlock": {
      const lang = node.attrs.language as string | null;
      const meta = node.attrs.meta as string | null;
      const value = node.textContent.replaceAll(controlChars, "");
      return { type: "code", lang, meta: lang ? meta : null, value };
    }
    case "bulletList":
    case "taskList":
      return list(node, false);
    case "orderedList":
      return list(node, true);
    case "callout":
      return {
        type: "callout",
        kind: node.attrs.kind as CalloutNode["kind"],
        data: { hName: "aside" },
        children: blocks(node),
      };
    case "details":
      return {
        type: "toggle",
        summary: node.child(0).textContent.replaceAll(/\s*\n\s*/g, " "),
        data: { hName: "details" },
        children: blocks(node.child(1)),
      };
    default:
      return paragraph(node);
  }
}

function literalOf(node: Link): string | null {
  const [only, ...others] = node.children;
  if (only?.type !== "text" || others.length > 0 || node.title) return null;
  const raw = only.value;
  if (!literalUrl.test(raw) || !literalEnd.test(raw) || hrefOf(raw) !== node.url) return null;
  return raw;
}

const link: Handle & { peek?: Handle } = (node: Link, parent, state, info) => {
  const literal = literalOf(node);
  if (literal && /^[\s(]?$/.test(info.before) && /^[\s]?$/.test(info.after)) return literal;
  return defaultHandlers.link(node, parent, state, info);
};
link.peek = (node: Link) => literalOf(node)?.[0] ?? "[";

const callout: Handle = (node: CalloutNode, _parent, state, info) => {
  const exit = state.enter("blockquote");
  const tracker = state.createTracker(info);
  tracker.move("> ");
  tracker.shift(2);
  const flow = state.containerFlow(node, tracker.current());
  exit();
  const gap = node.children[0]?.type === "paragraph" ? "\n" : "\n\n";
  const text = `[!${node.kind.toUpperCase()}]${flow === "" ? "" : gap + flow}`;
  return state.indentLines(text, (line, _index, blank) => `>${blank ? "" : " "}${line}`);
};

const toggle: Handle = (node: ToggleNode, _parent, state, info) => {
  const exit = state.enter("blockquote");
  const flow = state.containerFlow(node, state.createTracker(info).current());
  exit();
  const start = `<details>\n<summary>${encodeSummary(node.summary)}</summary>\n\n`;
  return `${start}${flow === "" ? "" : `${flow}\n\n`}</details>`;
};

const joinBlocks: Join = (left, right) => {
  if (left.type === "toggle" || right.type === "toggle") return 1;
  return left.type === "blockquote" || left.type === "callout" ? 1 : undefined;
};

const options: Options = {
  bullet: "-",
  rule: "-",
  emphasis: "*",
  strong: "*",
  fences: true,
  listItemIndent: "one",
  extensions: [
    gfmToMarkdown(),
    { handlers: { link, callout, toggle } as Options["handlers"], join: [joinBlocks] },
  ],
};

function render(children: RootContent[]): string {
  const root: Root = { type: "root", children };
  return toMarkdown(root, options).replace(/\n+$/, "");
}

export function descriptionToMarkdown(doc: Node): string {
  return render(blocks(doc));
}

type Piece = { text: string; expected: readonly Node[]; origin: number | null };

function matchBlocks(opened: OpenedDescription, doc: Node): (number | null)[] {
  const current = childrenOf(doc);
  const origins = current.map((): number | null => null);
  const used = new Set<number>();
  const claim = (at: number, origin: number): boolean => {
    const source = opened.blocks[origin];
    const node = current[at];
    if (!source || !node || used.has(origin) || !source.node.eq(node)) return false;
    origins[at] = origin;
    used.add(origin);
    return true;
  };
  let start = 0;
  while (start < current.length && claim(start, start)) start++;
  let back = 1;
  while (
    current.length - back >= start &&
    claim(current.length - back, opened.blocks.length - back)
  ) {
    back++;
  }
  for (let at = start; at <= current.length - back; at++) {
    for (let origin = start; origin < opened.blocks.length; origin++) if (claim(at, origin)) break;
  }
  return origins;
}

function piecesOf(opened: OpenedDescription, doc: Node): Piece[] | null {
  const pieces: Piece[] = [];
  const origins = matchBlocks(opened, doc);
  for (const [i, node] of childrenOf(doc).entries()) {
    const origin = origins[i] ?? null;
    const source = origin === null ? undefined : opened.blocks[origin];
    if (source) {
      const text = opened.source.slice(source.start, source.end);
      pieces.push({ text, expected: [source.node], origin });
      continue;
    }
    if (isEmptyParagraph(node)) continue;
    const text = render([block(node)]);
    const parsed = openDescription(doc.type.schema, text);
    if (!parsed) return null;
    pieces.push({ text, expected: parsed.blocks.map((b) => b.node), origin: null });
  }
  return pieces;
}

function joinPieces(opened: OpenedDescription, pieces: readonly Piece[]): string {
  let text = "";
  for (const [i, piece] of pieces.entries()) {
    const previous = pieces[i - 1];
    const source = piece.origin === null ? undefined : opened.blocks[piece.origin];
    const before = piece.origin === null ? undefined : opened.blocks[piece.origin - 1];
    if (previous) {
      const adjacent = source && before && previous.origin === (piece.origin ?? 0) - 1;
      text += adjacent ? opened.source.slice(before.end, source.start) : "\n\n";
    } else if (source && piece.origin === 0) {
      text += opened.source.slice(0, source.start);
    }
    text += piece.text;
  }
  const last = pieces.at(-1)?.origin;
  if (last !== undefined && last !== null && last === opened.blocks.length - 1) {
    text += opened.source.slice(opened.blocks[last]?.end);
  }
  return text;
}

function reads(doc: Node, text: string, pieces: readonly Piece[]): boolean {
  const parsed = openDescription(doc.type.schema, text);
  const expected = pieces.flatMap((p) => p.expected);
  return (
    parsed !== null &&
    parsed.blocks.length === expected.length &&
    parsed.blocks.every((b, i) => expected[i]?.eq(b.node))
  );
}

export function composeDescription(opened: OpenedDescription, doc: Node): string {
  if (doc.eq(opened.doc)) return opened.source;
  const pieces = piecesOf(opened, doc);
  if (pieces) {
    const text = joinPieces(opened, pieces);
    if (reads(doc, text, pieces)) return text;
  }
  return descriptionToMarkdown(doc);
}
