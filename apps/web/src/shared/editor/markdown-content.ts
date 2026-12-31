const invisible = /[\s\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;
const htmlTag = /<!--[\s\S]*?(?:-->|$)|<\/?[a-z][^<>]*>/gi;
const definition = /^ {0,3}\[[^\]\n]+\]:.*$/gm;
const blankEntity = /&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|lrm|rlm|shy|#160|#8203|#xa0|#x200b);/gi;
const calloutMark = /\[!(?:note|tip|important|warning|caution)\]/gi;
const emptyLink = /!?\[[\s*_~`]*\]\([^()]*\)/g;
const blockMarks = /^(?:\s|>|[-+*](?=\s|$)|\d{1,9}[.)](?=\s|$)|\[[ x]?\](?=\s|$)|#{1,6}(?=\s|$))+/i;
const ruleOrFence = /^(?:(?:[-*_=]\s*){2,}|`{3,}[^`]*|~{3,}.*|[|:\-\s]+)$/;
const inlineMarks = /\\([!-/:-@[-`{-~])|[*_~`]/g;

const maxNesting = 50;
const nestingMark = /[ \t]*(?:>|[-+*](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))/y;
const dividerLine = /^[ \t]*([-*])(?:[ \t]*\1)*[ \t]*$/;

function nestingOf(line: string): number {
  if (dividerLine.test(line)) return 0;
  let count = 0;
  nestingMark.lastIndex = 0;
  while (nestingMark.test(line)) count++;
  return count;
}

export function isNestedTooDeep(source: string): boolean {
  return source.split(/\r\n?|\n/).some((line) => nestingOf(line) > maxNesting);
}

export function visibleLength(text: string): number {
  return text.replace(invisible, "").length;
}

export function isBlankMarkdown(source: string): boolean {
  if (visibleLength(source) === 0) return true;
  const lines = source
    .replace(definition, "")
    .replace(htmlTag, "")
    .replace(blankEntity, "")
    .replace(calloutMark, "")
    .replace(emptyLink, "")
    .split(/\r\n?|\n/);
  return lines.every((line) => {
    const text = line.replace(blockMarks, "").trim();
    if (ruleOrFence.test(text)) return true;
    return (
      visibleLength(text.replace(inlineMarks, (_mark, escaped?: string) => escaped ?? "")) === 0
    );
  });
}

export function markdownLength(source: string): number {
  return [...source.trim()].length;
}
