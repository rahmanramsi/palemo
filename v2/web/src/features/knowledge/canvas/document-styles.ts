import type {
  CanvasElement,
  HeadingLevel,
  WordStyle,
} from "@/features/knowledge/canvas/editor-library";

export type StyleId = "body" | HeadingLevel;
export type DocumentStyles = Record<StyleId, WordStyle>;

const PARAGRAPH_START = "\u200b";
const HEADING_SIZES: Record<HeadingLevel, number> = {
  first: 26,
  second: 24,
  third: 22,
  fourth: 20,
  fifth: 18,
  sixth: 16,
};

export const HEADING_LEVELS = Object.keys(HEADING_SIZES) as HeadingLevel[];

function numberOf(element: CanvasElement | undefined, property: string): number {
  const value = element?.[property];
  return typeof value === "number" ? value : 0;
}

function lookOf(
  start: CanvasElement | undefined,
  text: CanvasElement,
  defaults: { font: string; size: number },
): WordStyle {
  const rowMargin = text["rowMargin"];
  return {
    heading: (text["level"] as HeadingLevel | undefined) ?? null,
    font: typeof text["font"] === "string" ? text["font"] : defaults.font,
    size: numberOf(text, "size") || defaults.size,
    bold: text["bold"] === true,
    italic: text["italic"] === true,
    color: typeof text["color"] === "string" ? text["color"] : null,
    spaceBefore: numberOf(start, "spaceBefore") || numberOf(text, "spaceBefore"),
    spaceAfter: numberOf(start, "spaceAfter") || numberOf(text, "spaceAfter"),
    lineSpacing: typeof rowMargin === "number" ? rowMargin : null,
  };
}

export function documentStyles(
  elements: CanvasElement[],
  defaults: { font: string; size: number },
): DocumentStyles {
  const counts = new Map<StyleId, Map<string, number>>();
  let start: CanvasElement | undefined;
  let wanted = true;
  for (const element of elements) {
    if (element.value === PARAGRAPH_START) {
      start = element;
      wanted = true;
      continue;
    }
    const isText = element.value.trim() !== "" && (!element.type || element.type === "text");
    if (!wanted || !isText) continue;
    wanted = false;
    const look = lookOf(start, element, defaults);
    if (!look.heading && element["listId"]) continue;
    const id = look.heading ?? "body";
    const looks = counts.get(id) ?? new Map<string, number>();
    const key = JSON.stringify(look);
    looks.set(key, (looks.get(key) ?? 0) + 1);
    counts.set(id, looks);
  }
  const usual = (id: StyleId): WordStyle | null => {
    const looks = [...(counts.get(id) ?? [])].sort(([, a], [, b]) => b - a);
    return looks[0] ? (JSON.parse(looks[0][0]) as WordStyle) : null;
  };
  const body: WordStyle = usual("body") ?? {
    heading: null,
    font: defaults.font,
    size: defaults.size,
    bold: false,
    italic: false,
    color: null,
    spaceBefore: 0,
    spaceAfter: 0,
    lineSpacing: null,
  };
  const headings: Partial<DocumentStyles> = {};
  let above: WordStyle | null = null;
  for (const level of HEADING_LEVELS) {
    const usualSize = HEADING_SIZES[level];
    const look: WordStyle = usual(level) ?? {
      ...(above ?? { ...body, bold: true, color: null }),
      heading: level,
      size: Math.min(usualSize, above?.size ?? usualSize),
    };
    headings[level] = look;
    above = look;
  }
  return { body, ...headings } as DocumentStyles;
}
