import type { JSONContent } from "@tiptap/core";
import { Node, type Schema } from "@tiptap/pm/model";
import type { Code, List, ListItem, PhrasingContent, Root, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

import { isNestedTooDeep } from "@/shared/editor/markdown-content";
import { hasMask, maskMentions, splitMasked, unmaskMentions } from "@/shared/editor/mention-tokens";
import { foldBlocks, toggleContentOf } from "@/shared/lib/markdown-blocks";
import { safeUrl } from "@/shared/lib/safe-markdown-url";

type Mark = NonNullable<JSONContent["marks"]>[number];

export type SourceBlock = { node: Node; start: number; end: number };
export type OpenedMarkdown = { source: string; blocks: SourceBlock[]; doc: Node };

class Unsupported extends Error {}

function unsupported(): never {
  throw new Unsupported();
}

const lineEnd = /\r\n?|\n/;
const emptyParagraph: JSONContent = { type: "paragraph" };

export function parseMarkdown(source: string): Root {
  const root = fromMarkdown(source, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });
  foldBlocks(root, source);
  return root;
}

function unmasked(value: string | null | undefined): string | null {
  return value == null ? null : unmaskMentions(value);
}

function textNode(text: string, marks: Mark[]): JSONContent[] {
  if (text === "") return [];
  return [{ type: "text", text, ...(marks.length > 0 ? { marks } : {}) }];
}

function withMark(marks: Mark[], mark: Mark): Mark[] {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark];
}

function lineNodes(line: string, marks: Mark[]): JSONContent[] {
  return splitMasked(line).flatMap((part) =>
    "id" in part
      ? [{ type: "mention", attrs: { id: part.id }, ...(marks.length > 0 ? { marks } : {}) }]
      : textNode(part.text, marks),
  );
}

function inline(nodes: readonly PhrasingContent[], marks: Mark[] = []): JSONContent[] {
  return nodes.flatMap((node): JSONContent[] => {
    switch (node.type) {
      case "text":
        return node.value
          .split(lineEnd)
          .flatMap((line, i) => [
            ...(i > 0 ? textNode(" ", [...marks, { type: "softBreak" }]) : []),
            ...lineNodes(line, marks),
          ]);
      case "break":
        return [{ type: "hardBreak", ...(marks.length > 0 ? { marks } : {}) }];
      case "strong":
        return inline(node.children, withMark(marks, { type: "bold" }));
      case "emphasis":
        return inline(node.children, withMark(marks, { type: "italic" }));
      case "delete":
        return inline(node.children, withMark(marks, { type: "strike" }));
      case "inlineCode":
        return textNode(unmaskMentions(node.value).replaceAll(new RegExp(lineEnd, "g"), " "), [
          ...marks,
          { type: "code" },
        ]);
      case "link": {
        if (safeUrl(node.url) === "" || node.children.length === 0) return unsupported();
        const attrs = { href: unmaskMentions(node.url), title: unmasked(node.title) };
        return inline(node.children, withMark(marks, { type: "link", attrs }));
      }
      default:
        return unsupported();
    }
  });
}

function withInline(type: string, nodes: readonly PhrasingContent[], attrs?: object): JSONContent {
  const content = inline(nodes);
  return {
    type,
    ...(attrs ? { attrs } : {}),
    ...(content.length > 0 ? { content } : {}),
  };
}

function paragraph(nodes: readonly PhrasingContent[]): JSONContent {
  const only = nodes.length === 1 ? nodes[0] : undefined;
  if (only?.type === "text" && only.value.trim() === "") return emptyParagraph;
  return withInline("paragraph", nodes);
}

function listItem(item: ListItem, isTask: boolean): JSONContent {
  const [first] = item.children;
  if (first && first.type !== "paragraph") return unsupported();
  const content = first ? blocks(item.children) : [emptyParagraph];
  return isTask
    ? { type: "taskItem", attrs: { checked: item.checked === true }, content }
    : { type: "listItem", content };
}

function list(node: List): JSONContent {
  const tasks = node.children.filter((item) => typeof item.checked === "boolean").length;
  const isTask = tasks > 0;
  if (isTask && (node.ordered || tasks !== node.children.length)) return unsupported();
  const loose = node.spread === true || node.children.some((item) => item.spread === true);
  const content = node.children.map((item) => listItem(item, isTask));
  if (node.ordered) {
    return { type: "orderedList", attrs: { start: node.start ?? 1, loose }, content };
  }
  return { type: isTask ? "taskList" : "bulletList", attrs: { loose }, content };
}

function codeBlock(node: Code): JSONContent {
  const text = unmaskMentions(node.value).replaceAll(/\r\n?/g, "\n");
  return {
    type: "codeBlock",
    attrs: { language: unmasked(node.lang), meta: unmasked(node.meta) },
    ...(text === "" ? {} : { content: [{ type: "text", text }] }),
  };
}

function container(nodes: readonly RootContent[]): JSONContent[] {
  return nodes.length > 0 ? blocks(nodes) : [emptyParagraph];
}

function block(node: RootContent): JSONContent {
  switch (node.type) {
    case "paragraph":
      return paragraph(node.children);
    case "heading":
      return withInline("heading", node.children, { level: node.depth });
    case "thematicBreak":
      return { type: "horizontalRule" };
    case "blockquote":
      return { type: "blockquote", content: container(node.children) };
    case "code":
      return codeBlock(node);
    case "list":
      return list(node);
    case "callout":
      return {
        type: "callout",
        attrs: { kind: node.kind },
        content: container(node.children),
      };
    case "toggle":
      return {
        type: "details",
        content: [
          {
            type: "detailsSummary",
            ...(node.summary === ""
              ? {}
              : { content: [{ type: "text", text: unmaskMentions(node.summary) }] }),
          },
          { type: "detailsContent", content: container(toggleContentOf(node)) },
        ],
      };
    default:
      return unsupported();
  }
}

function blocks(nodes: readonly RootContent[]): JSONContent[] {
  return nodes.map(block);
}

export function openMarkdown(schema: Schema, source: string): OpenedMarkdown | null {
  const withMentions = schema.nodes["mention"] !== undefined;
  try {
    if (hasMask(source) || isNestedTooDeep(source)) return unsupported();
    const sourceBlocks = parseMarkdown(withMentions ? maskMentions(source) : source).children.map(
      (child): SourceBlock => {
        const start = child.position?.start.offset;
        const end = child.position?.end.offset;
        if (start === undefined || end === undefined) return unsupported();
        return { node: Node.fromJSON(schema, block(child)), start, end };
      },
    );
    const content =
      sourceBlocks.length > 0
        ? sourceBlocks.map((b) => b.node)
        : [Node.fromJSON(schema, emptyParagraph)];
    const doc = schema.topNodeType.createChecked(null, content);
    return { source, blocks: sourceBlocks, doc };
  } catch (error) {
    if (error instanceof Unsupported || error instanceof RangeError) return null;
    throw error;
  }
}
