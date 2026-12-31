import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

import { isNestedTooDeep } from "@/shared/editor/markdown-content";

const noteFormats: ReadonlySet<Nodes["type"]> = new Set<Nodes["type"]>([
  "root",
  "paragraph",
  "text",
  "strong",
  "emphasis",
  "delete",
  "inlineCode",
  "link",
  "break",
  "list",
  "listItem",
]);

function isNoteFormat(node: Nodes): boolean {
  if (!noteFormats.has(node.type)) return false;
  if (node.type === "listItem" && typeof node.checked === "boolean") return false;
  return !("children" in node) || node.children.every(isNoteFormat);
}

export function hasOnlyNoteFormats(text: string): boolean {
  if (isNestedTooDeep(text)) return false;
  return isNoteFormat(
    fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }),
  );
}
