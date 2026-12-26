import type {
  EditorOptions,
  Margins,
  PaperDirection,
} from "@/features/knowledge/canvas/editor-library";

export type PaperId = "a4" | "letter" | "legal" | "f4" | "a5" | "a3";
export type Paper = Pick<EditorOptions, "width" | "height" | "paperDirection" | "margins">;

const PX_PER_CM = 96 / 2.54;
const SAME_PAPER_PX = 3;
const SMALLEST_TEXT_AREA_PX = 96;

export const PAPERS: { id: PaperId; width: number; height: number; size: [number, number] }[] = [
  { id: "a4", width: 794, height: 1123, size: [21, 29.7] },
  { id: "f4", width: 813, height: 1247, size: [21.5, 33] },
  { id: "letter", width: 816, height: 1056, size: [21.59, 27.94] },
  { id: "legal", width: 816, height: 1344, size: [21.59, 35.56] },
  { id: "a5", width: 559, height: 794, size: [14.8, 21] },
  { id: "a3", width: 1123, height: 1587, size: [29.7, 42] },
];

export type MarginPresetId = "normal" | "narrow" | "moderate" | "wide";

export const MARGIN_PRESETS: { id: MarginPresetId; centimetres: Margins }[] = [
  { id: "normal", centimetres: [2.54, 2.54, 2.54, 2.54] },
  { id: "narrow", centimetres: [1.27, 1.27, 1.27, 1.27] },
  { id: "moderate", centimetres: [2.54, 1.91, 2.54, 1.91] },
  { id: "wide", centimetres: [2.54, 5.08, 2.54, 5.08] },
];

export function paperOf({ width, height, paperDirection, margins }: EditorOptions): Paper {
  return { width, height, paperDirection, margins: [...margins] };
}

export function namedPaper({ width, height }: { width: number; height: number }) {
  return PAPERS.find(
    (paper) =>
      Math.abs(paper.width - width) <= SAME_PAPER_PX &&
      Math.abs(paper.height - height) <= SAME_PAPER_PX,
  );
}

export function centimetres(px: number): number {
  return Math.round((px / PX_PER_CM) * 100) / 100;
}

export function shownMargins(margins: Margins, direction: PaperDirection): Margins {
  const [top, right, bottom, left] = margins;
  const shown: Margins =
    direction === "horizontal" ? [right, bottom, left, top] : [top, right, bottom, left];
  return shown.map(centimetres) as Margins;
}

export function storedMargins(shown: Margins, direction: PaperDirection): Margins {
  const [top, right, bottom, left] = shown.map(
    (cm) => Math.round(cm * PX_PER_CM * 10) / 10,
  ) as Margins;
  return direction === "horizontal" ? [left, top, right, bottom] : [top, right, bottom, left];
}

export function marginsFit(margins: Margins, { width, height }: { width: number; height: number }) {
  const [top, right, bottom, left] = margins;
  return (
    margins.every((margin) => Number.isFinite(margin) && margin >= 0) &&
    left + right <= width - SMALLEST_TEXT_AREA_PX &&
    top + bottom <= height - SMALLEST_TEXT_AREA_PX
  );
}

export function pageWidth({ width, height, paperDirection }: Omit<Paper, "margins">): number {
  return paperDirection === "horizontal" ? height : width;
}

export function textArea(paper: Paper): { width: number; height: number } {
  const [top, right, bottom, left] = paper.margins;
  const portrait = { width: paper.width - left - right, height: paper.height - top - bottom };
  return paper.paperDirection === "horizontal"
    ? { width: portrait.height, height: portrait.width }
    : portrait;
}
