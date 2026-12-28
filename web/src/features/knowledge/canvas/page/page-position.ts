import type { KnowledgeReadingBlock } from "@/api/generated/model/knowledgeReadingBlock";
import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import type { MarkEdges, ReadingMark } from "@/features/knowledge/phone/reading-position";

type Coordinate = { leftTop: number[]; leftBottom: number[] };
export type LaidOutPosition = { pageNo: number; coordinate: Coordinate };
export type LaidOutElement = {
  value: string;
  type?: string;
  trList?: { tdList: { positionList?: LaidOutPosition[] }[] }[];
};

type LaidOutDocument = {
  getOriginalMainElementList: () => LaidOutElement[];
  getPosition: () => { getOriginalMainPositionList: () => LaidOutPosition[] };
};

type Part = { kind: "text" | "table" | "image"; text: string; first: number; last: number };
export type PageMark = ReadingMark & { from: LaidOutPosition; to: LaidOutPosition };

const LOOK_AHEAD = 40;
const COMPARED_CHARACTERS = 40;
const ENDS_PARAGRAPH = new Set(["pageBreak", "sectionBreak", "separator"]);
const SPACE_LIKE = new Set(["tab", "lineBreak"]);

function comparable(text: string): string {
  return text.replace(/\s+/gu, " ").trim().slice(0, COMPARED_CHARACTERS);
}

function partsOf(elements: readonly LaidOutElement[]): Part[] {
  const parts: Part[] = [];
  let open: Part | null = null;
  let images: Part[] = [];
  const flush = () => {
    if (open && open.text.trim() !== "") parts.push(open);
    parts.push(...images);
    open = null;
    images = [];
  };
  elements.forEach((element, i) => {
    if (element.type === "table") {
      flush();
      parts.push({ kind: "table", text: "", first: i, last: i });
      return;
    }
    if (element.type === "image") {
      images.push({ kind: "image", text: "", first: i, last: i });
      return;
    }
    if (ENDS_PARAGRAPH.has(element.type ?? "")) {
      flush();
      return;
    }
    if (element.value === "\n" || element.value === "\u200b") flush();
    const text = SPACE_LIKE.has(element.type ?? "")
      ? " "
      : element.value.replace(/[\n\u200b]/gu, "");
    if (text === "" || element.type === "noteRef") return;
    open ??= { kind: "text", text: "", first: i, last: i };
    open.text += text;
    open.last = i;
  });
  flush();
  return parts;
}

function kindOf(block: KnowledgeReadingBlock): Part["kind"] {
  if (block.image) return "image";
  return block.type === "table" ? "table" : "text";
}

function isSame(part: Part, block: KnowledgeReadingBlock): boolean {
  if (part.kind !== kindOf(block)) return false;
  if (part.kind !== "text") return true;
  return comparable(part.text) === comparable(block.inlines.map((inline) => inline.text).join(""));
}

export function pageMarks(
  blocks: readonly KnowledgeReadingBlock[],
  elements: readonly LaidOutElement[],
  positions: readonly LaidOutPosition[],
): PageMark[] {
  const parts = partsOf(elements);
  const marks: PageMark[] = [];
  let next = 0;
  blocks.forEach((block, index) => {
    let found = -1;
    for (let i = next; i < Math.min(parts.length, next + LOOK_AHEAD) && found < 0; i++) {
      const part = parts[i];
      if (part && isSame(part, block)) found = i;
    }
    const part = parts[found];
    if (!part) return;
    next = found + 1;
    const from = positions[part.first];
    const to = positions[part.last];
    if (!from || !to) return;
    if (part.kind !== "table") {
      marks.push({ block: index, row: null, from, to });
      return;
    }
    elements[part.first]?.trList?.forEach((row, rowIndex) => {
      const cells = row.tdList.flatMap((cell) => cell.positionList ?? []);
      const first = cells[0];
      const last = cells.reduce<LaidOutPosition | undefined>(
        (low, cell) =>
          !low ||
          cell.pageNo > low.pageNo ||
          (cell.pageNo === low.pageNo &&
            (cell.coordinate.leftBottom[1] ?? 0) > (low.coordinate.leftBottom[1] ?? 0))
            ? cell
            : low,
        undefined,
      );
      if (first && last) marks.push({ block: index, row: rowIndex, from: first, to: last });
    });
  });
  return marks;
}

export function marksInEditor(
  editor: CanvasEditorInstance,
  blocks: readonly KnowledgeReadingBlock[],
): PageMark[] {
  const draw = editor.draw as unknown as LaidOutDocument;
  return pageMarks(
    blocks,
    draw.getOriginalMainElementList(),
    draw.getPosition().getOriginalMainPositionList(),
  );
}

export function markEdges(scroller: HTMLElement, marks: readonly PageMark[]) {
  const pageTops = new Map<number, number>();
  const topOf = (pageNo: number) => {
    let top = pageTops.get(pageNo);
    if (top === undefined) {
      top = scroller.querySelector(`[data-index="${pageNo}"]`)?.getBoundingClientRect().top ?? 0;
      pageTops.set(pageNo, top);
    }
    return top;
  };
  return (index: number): MarkEdges => {
    const mark = marks[index];
    if (!mark) return { top: 0, bottom: 0 };
    return {
      top: topOf(mark.from.pageNo) + (mark.from.coordinate.leftTop[1] ?? 0),
      bottom: topOf(mark.to.pageNo) + (mark.to.coordinate.leftBottom[1] ?? 0),
    };
  };
}
