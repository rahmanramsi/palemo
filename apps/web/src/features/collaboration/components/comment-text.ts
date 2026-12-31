import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

import { mentionLabel, type MentionPerson } from "@/shared/editor/mention-tokens";

const mentionTokens = /@\[user:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;
const markdownSpecial = /[\\`*_{}[\]()#+\-.!|<>~&]/g;
const wordAtStart = /^[\p{L}\p{N}]/u;
const wordAtEnd = /[\p{L}\p{N}]$/u;

type Range = { from: number; to: number };

function rangesOf(source: string): { strong: Range[]; code: Range[] } {
  const strong: Range[] = [];
  const code: Range[] = [];
  const visit = (node: Nodes) => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from !== undefined && to !== undefined) {
      if (node.type === "strong") strong.push({ from, to });
      if (node.type === "code" || node.type === "inlineCode") code.push({ from, to });
    }
    if ("children" in node) node.children.forEach(visit);
  };
  visit(fromMarkdown(source.replace(mentionTokens, (token) => `@${"x".repeat(token.length - 1)}`)));
  return { strong, code };
}

export function commentMarkdown(
  body: string,
  people: readonly MentionPerson[],
  unknownName: string,
): string {
  const matches = [...body.matchAll(mentionTokens)];
  if (matches.length === 0) return body;
  const names = new Map(people.map((person) => [person.id.toLowerCase(), person.name]));
  const { strong, code } = rangesOf(body);
  let text = "";
  let copied = 0;
  for (const match of matches) {
    const at = match.index;
    const end = at + match[0].length;
    const isIn = (ranges: readonly Range[]) => ranges.some((r) => r.from <= at && end <= r.to);
    const label = mentionLabel(names.get((match[1] ?? "").toLowerCase()) ?? unknownName);
    text += body.slice(copied, at);
    if (isIn(code)) {
      text += label.replaceAll("`", "'");
    } else {
      const escaped = label.replace(markdownSpecial, (character) => `\\${character}`);
      const before = body.slice(0, at);
      const followsText = wordAtEnd.test(before) || before.endsWith("\\");
      const followsMention = at > 0 && at === copied;
      const runsOn = !wordAtEnd.test(label) && wordAtStart.test(body.slice(end, end + 2));
      const isPlain = isIn(strong) || followsText || followsMention || runsOn;
      text += isPlain ? escaped : `**${escaped}**`;
    }
    copied = end;
  }
  return text + body.slice(copied);
}
