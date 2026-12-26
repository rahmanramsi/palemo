import type { CanvasDocument, CanvasElement } from "@/features/knowledge/canvas/editor-library";

const ZERO_WIDTH = /\u200b/gu;

function textOf(list: readonly CanvasElement[]): string {
  return list
    .map((element) => {
      if (element.type === "image" || element.type === "noteRef") return "";
      if (element.type === "pageBreak" || element.type === "separator") return "\n";
      if (element.type === "tab") return "\t";
      if (element.type === "lineBreak") return "\n";
      if (element.trList) {
        const rows = element.trList.map((row) =>
          row.tdList.map((cell) => textOf(cell.value).trim().replace(/\n/gu, " ")).join("\t"),
        );
        return `\n${rows.join("\n")}\n`;
      }
      const block = element.type === "title" || element.type === "list";
      return element.valueList
        ? `${block ? "\n" : ""}${textOf(element.valueList)}`
        : element.value.replace(ZERO_WIDTH, "\n");
    })
    .join("");
}

export function documentText({ data }: CanvasDocument): string {
  const notes = [data.footnotes, data.endnotes].flatMap((group) => Object.values(group ?? {}));
  return [data.main, ...notes]
    .map((list) => textOf(list))
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
