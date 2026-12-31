import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

const lineEnd = /\r\n?|\n/g;

export function withWrittenLineBreaks(source: string): string {
  if (!source.trim().includes("\n")) return source;
  const breaks: number[] = [];
  const visit = (node: Nodes) => {
    if (node.type === "blockquote" || node.type === "heading") return;
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (node.type === "text" && from !== undefined && to !== undefined) {
      for (const end of source.slice(from, to).matchAll(lineEnd)) breaks.push(from + end.index);
    }
    if ("children" in node) node.children.forEach(visit);
  };
  visit(fromMarkdown(source));
  let text = "";
  let copied = 0;
  for (const at of breaks) {
    text += `${source.slice(copied, at)}\\`;
    copied = at;
  }
  return text + source.slice(copied);
}
