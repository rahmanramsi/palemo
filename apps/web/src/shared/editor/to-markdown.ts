import type { Node } from "@tiptap/pm/model";
import type { BlockContent, Link, List, ListItem, Root, RootContent } from "mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import {
  defaultHandlers,
  toMarkdown,
  type Handle,
  type Join,
  type Options,
} from "mdast-util-to-markdown";

import {
  controlChars,
  headingPhrasing,
  hrefOf,
  isEmptyParagraph,
  literalEnd,
  literalUrl,
  phrasing,
  type MentionNode,
} from "@/shared/editor/inline-to-markdown";
import { encodeSummary, type CalloutNode, type ToggleNode } from "@/shared/lib/markdown-blocks";

export function childrenOf(node: Node): Node[] {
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

const mention: Handle & { peek?: Handle } = (node: MentionNode) => node.value;
mention.peek = () => "@";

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
    { handlers: { link, mention, callout, toggle } as Options["handlers"], join: [joinBlocks] },
  ],
};

function render(children: RootContent[]): string {
  const root: Root = { type: "root", children };
  return toMarkdown(root, options).replace(/\n+$/, "");
}

export function blockToMarkdown(node: Node): string {
  return render([block(node)]);
}

export function docToMarkdown(doc: Node): string {
  return render(blocks(doc));
}
