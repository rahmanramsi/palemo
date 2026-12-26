import type {
  CanvasData,
  CanvasDocument,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";

const STORED_PARTS = new Set([
  "header",
  "headerFirst",
  "headerEven",
  "main",
  "footer",
  "footerFirst",
  "footerEven",
  "footnotes",
  "endnotes",
]);
const PICTURE_NAME = /[0-9a-f]{32}\.(?:png|jpg|gif|webp)$/;

function mapImages(list: CanvasElement[], rename: (value: string) => string): CanvasElement[] {
  return list.map((element) => {
    const next = { ...element };
    if (element.type === "image") next.value = rename(element.value);
    if (element.valueList) next.valueList = mapImages(element.valueList, rename);
    if (element.trList) {
      next.trList = element.trList.map((row) => ({
        ...row,
        tdList: row.tdList.map((cell) => ({ ...cell, value: mapImages(cell.value, rename) })),
      }));
    }
    return next;
  });
}

function mapData(data: CanvasData, rename: (value: string) => string): CanvasData {
  const entries = Object.entries(data).map(([band, content]) => {
    if (Array.isArray(content)) return [band, mapImages(content, rename)];
    if (!content) return [band, content];
    return [
      band,
      Object.fromEntries(
        Object.entries(content).map(([id, note]) => [id, mapImages(note, rename)]),
      ),
    ];
  });
  return Object.fromEntries(entries) as CanvasData;
}

export function withPictureUrls(data: CanvasData, mediaBase: string): CanvasData {
  return mapData(data, (name) => `${mediaBase}${name}`);
}

export function toStored(
  value: { version: string; data: CanvasData },
  options: CanvasDocument["options"],
): CanvasDocument {
  const parts = Object.entries(value.data).filter(([part]) => STORED_PARTS.has(part));
  const data = mapData(
    Object.fromEntries(parts) as CanvasData,
    (url) => PICTURE_NAME.exec(url)?.[0] ?? url,
  );
  return { version: value.version, data, options };
}

export const PX_PER_PT = 96 / 72;

export function pointsOf(px: number): number {
  return Math.round((px / PX_PER_PT) * 2) / 2;
}

export function linkAddress(input: string): string | null {
  const text = input.trim();
  if (text === "") return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export const SMALLEST_SCALE = 0.3;
export const LARGEST_SCALE = 3;

export function widthScale(available: number, pageWidth: number): number {
  const scale = Math.floor((available / pageWidth) * 100) / 100;
  return Math.min(LARGEST_SCALE, Math.max(SMALLEST_SCALE, scale));
}

export function fittedScale(available: number, pageWidth: number): number {
  return Math.min(1, widthScale(available, pageWidth));
}
