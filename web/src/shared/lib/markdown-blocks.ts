import type { Html, Nodes, Parent, Root, RootContent } from "mdast";

export const calloutKinds = ["note", "tip", "important", "warning", "caution"] as const;
export type CalloutKind = (typeof calloutKinds)[number];

type HastHints = { hName: string; hProperties?: Record<string, string> };

export interface CalloutNode extends Parent {
  type: "callout";
  kind: CalloutKind;
  children: RootContent[];
  data: HastHints;
}

export interface ToggleSummaryNode extends Parent {
  type: "toggleSummary";
  children: RootContent[];
  data: HastHints;
}

export interface ToggleContentNode extends Parent {
  type: "toggleContent";
  children: RootContent[];
  data: HastHints;
}

export interface ToggleNode extends Parent {
  type: "toggle";
  summary: string;
  children: RootContent[];
  data: HastHints;
}

declare module "mdast" {
  interface RootContentMap {
    callout: CalloutNode;
    toggle: ToggleNode;
    toggleSummary: ToggleSummaryNode;
    toggleContent: ToggleContentNode;
  }
}

const toggleStart = /^<details>\n<summary>([^<\n]*)<\/summary>$/;
const toggleEnd = "</details>";
const calloutStart = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i;

function decodeSummary(text: string): string {
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

export function encodeSummary(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function positionBetween(start: Nodes, end: Nodes): Pick<RootContent, "position"> {
  if (!start.position || !end.position) return {};
  return { position: { start: start.position.start, end: end.position.end } };
}

function toggleNode(start: Html, end: Html, summary: string, content: RootContent[]): ToggleNode {
  const text = decodeSummary(summary);
  return {
    type: "toggle",
    summary: text,
    data: { hName: "details" },
    children: [
      {
        type: "toggleSummary",
        data: { hName: "summary" },
        children: [{ type: "text", value: text }],
      },
      { type: "toggleContent", data: { hName: "div" }, children: content },
    ],
    ...positionBetween(start, end),
  };
}

function foldToggles(children: RootContent[]): RootContent[] {
  const levels: { start: Html; summary: string; content: RootContent[] }[] = [];
  const result: RootContent[] = [];
  for (const child of children) {
    const target = levels.at(-1)?.content ?? result;
    if (child.type === "html") {
      const summary = toggleStart.exec(child.value)?.[1];
      if (summary !== undefined) {
        levels.push({ start: child, summary, content: [] });
        continue;
      }
      if (child.value === toggleEnd) {
        const level = levels.pop();
        if (level) {
          const node = toggleNode(level.start, child, level.summary, level.content);
          (levels.at(-1)?.content ?? result).push(node);
          continue;
        }
      }
    }
    target.push(child);
  }
  while (levels.length > 0) {
    const level = levels.pop();
    if (level) (levels.at(-1)?.content ?? result).push(level.start, ...level.content);
  }
  return result;
}

function calloutOf(node: RootContent, source: string): RootContent {
  if (node.type !== "blockquote") return node;
  const [first, ...rest] = node.children;
  if (first?.type !== "paragraph") return node;
  const [text, ...inline] = first.children;
  if (text?.type !== "text") return node;
  const match = calloutStart.exec(text.value);
  const offset = text.position?.start.offset;
  if (!match?.[1] || offset === undefined || !source.startsWith("[!", offset)) return node;
  const endsLine = text.value.length > match[0].length || match[0].endsWith("\n");
  if (!endsLine && inline.length > 0 && inline[0]?.type !== "break") return node;
  const remaining = text.value.slice(match[0].length);
  const after = !endsLine && inline[0]?.type === "break" ? inline.slice(1) : inline;
  const phrasing = remaining === "" ? after : [{ ...text, value: remaining }, ...after];
  const kind = match[1].toLowerCase() as CalloutKind;
  return {
    type: "callout",
    kind,
    data: { hName: "aside", hProperties: { dataCallout: kind } },
    children: phrasing.length > 0 ? [{ ...first, children: phrasing }, ...rest] : rest,
    ...(node.position ? { position: node.position } : {}),
  };
}

function foldChildren(node: Nodes, source: string): void {
  if (!("children" in node)) return;
  const parent = node as { children: RootContent[] };
  for (const child of parent.children) foldChildren(child, source);
  if (node.type !== "root" && node.type !== "blockquote" && node.type !== "listItem") return;
  parent.children = foldToggles(parent.children.map((child) => calloutOf(child, source)));
}

export function toggleContentOf(node: ToggleNode): RootContent[] {
  return node.children.flatMap((child) => (child.type === "toggleContent" ? child.children : []));
}

export function foldBlocks(root: Root, source: string): void {
  foldChildren(root, source);
}

export function remarkBlocks() {
  return (root: Root, file: { toString(): string }) => foldBlocks(root, String(file));
}
