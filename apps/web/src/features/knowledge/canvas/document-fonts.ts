import carlitoRegular from "@fontsource/carlito/files/carlito-latin-400-normal.woff2?url";
import carlitoExt from "@fontsource/carlito/files/carlito-latin-ext-400-normal.woff2?url";
import carlitoItalic from "@fontsource/carlito/files/carlito-latin-400-italic.woff2?url";
import carlitoExtItalic from "@fontsource/carlito/files/carlito-latin-ext-400-italic.woff2?url";
import carlitoBold from "@fontsource/carlito/files/carlito-latin-700-normal.woff2?url";
import carlitoExtBold from "@fontsource/carlito/files/carlito-latin-ext-700-normal.woff2?url";
import carlitoBoldItalic from "@fontsource/carlito/files/carlito-latin-700-italic.woff2?url";
import carlitoExtBoldItalic from "@fontsource/carlito/files/carlito-latin-ext-700-italic.woff2?url";
import arimoRegular from "@fontsource/arimo/files/arimo-latin-400-normal.woff2?url";
import arimoExt from "@fontsource/arimo/files/arimo-latin-ext-400-normal.woff2?url";
import arimoItalic from "@fontsource/arimo/files/arimo-latin-400-italic.woff2?url";
import arimoExtItalic from "@fontsource/arimo/files/arimo-latin-ext-400-italic.woff2?url";
import arimoBold from "@fontsource/arimo/files/arimo-latin-700-normal.woff2?url";
import arimoExtBold from "@fontsource/arimo/files/arimo-latin-ext-700-normal.woff2?url";
import arimoBoldItalic from "@fontsource/arimo/files/arimo-latin-700-italic.woff2?url";
import arimoExtBoldItalic from "@fontsource/arimo/files/arimo-latin-ext-700-italic.woff2?url";
import tinosRegular from "@fontsource/tinos/files/tinos-latin-400-normal.woff2?url";
import tinosExt from "@fontsource/tinos/files/tinos-latin-ext-400-normal.woff2?url";
import tinosItalic from "@fontsource/tinos/files/tinos-latin-400-italic.woff2?url";
import tinosExtItalic from "@fontsource/tinos/files/tinos-latin-ext-400-italic.woff2?url";
import tinosBold from "@fontsource/tinos/files/tinos-latin-700-normal.woff2?url";
import tinosExtBold from "@fontsource/tinos/files/tinos-latin-ext-700-normal.woff2?url";
import tinosBoldItalic from "@fontsource/tinos/files/tinos-latin-700-italic.woff2?url";
import tinosExtBoldItalic from "@fontsource/tinos/files/tinos-latin-ext-700-italic.woff2?url";

import dmSans from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?url";
import dmSansExt from "@fontsource-variable/dm-sans/files/dm-sans-latin-ext-wght-normal.woff2?url";

import type { CanvasData, CanvasElement } from "@/features/knowledge/canvas/editor-library";

type Face = {
  weight: "400" | "700" | "100 1000";
  style: "normal" | "italic";
  latin: string;
  latinExt: string;
};

const LATIN =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT =
  "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF";
const BEYOND_LATIN =
  /[\u0100-\u0130\u0132-\u0151\u0154-\u02ba\u1e00-\u1e9f\u1ef2-\u1eff\u20a0-\u20ab\u20ad-\u20c0\u2113\ua720-\ua7ff]/;

const SUBSTITUTES: Record<string, readonly Face[]> = {
  Calibri: [
    { weight: "400", style: "normal", latin: carlitoRegular, latinExt: carlitoExt },
    { weight: "400", style: "italic", latin: carlitoItalic, latinExt: carlitoExtItalic },
    { weight: "700", style: "normal", latin: carlitoBold, latinExt: carlitoExtBold },
    { weight: "700", style: "italic", latin: carlitoBoldItalic, latinExt: carlitoExtBoldItalic },
  ],
  Arial: [
    { weight: "400", style: "normal", latin: arimoRegular, latinExt: arimoExt },
    { weight: "400", style: "italic", latin: arimoItalic, latinExt: arimoExtItalic },
    { weight: "700", style: "normal", latin: arimoBold, latinExt: arimoExtBold },
    { weight: "700", style: "italic", latin: arimoBoldItalic, latinExt: arimoExtBoldItalic },
  ],
  "Times New Roman": [
    { weight: "400", style: "normal", latin: tinosRegular, latinExt: tinosExt },
    { weight: "400", style: "italic", latin: tinosItalic, latinExt: tinosExtItalic },
    { weight: "700", style: "normal", latin: tinosBold, latinExt: tinosExtBold },
    { weight: "700", style: "italic", latin: tinosBoldItalic, latinExt: tinosExtBoldItalic },
  ],
};

export const DEFAULT_DOCUMENT_FONT = "DM Sans Variable";
export const DOCUMENT_FONTS = [...Object.keys(SUBSTITUTES), DEFAULT_DOCUMENT_FONT];

const FACES: Record<string, readonly Face[]> = {
  ...SUBSTITUTES,
  [DEFAULT_DOCUMENT_FONT]: [
    { weight: "100 1000", style: "normal", latin: dmSans, latinExt: dmSansExt },
  ],
};

export type FontUse = { family: string; bold: boolean; italic: boolean; extended: boolean };

function localName(family: string, { weight, style }: Face): string {
  return [family, weight === "700" ? "Bold" : "", style === "italic" ? "Italic" : ""]
    .filter(Boolean)
    .join(" ");
}

const registered = new Set<string>();

function registerFamily(family: string) {
  const faces = FACES[family];
  if (!faces || registered.has(family)) return;
  registered.add(family);
  for (const face of faces) {
    const { weight, style } = face;
    const local = family in SUBSTITUTES ? `local("${localName(family, face)}"), ` : "";
    const files = [
      [face.latin, LATIN],
      [face.latinExt, LATIN_EXT],
    ] as const;
    for (const [url, unicodeRange] of files) {
      document.fonts.add(
        new FontFace(family, `${local}url("${url}") format("woff2")`, {
          weight,
          style,
          unicodeRange,
        }),
      );
    }
  }
}

export function fontsUsed(data: CanvasData, defaultFont: string): FontUse[] {
  const uses = new Map<string, FontUse>();
  const note = (element: CanvasElement) => {
    const family = typeof element["font"] === "string" ? element["font"] : defaultFont;
    const bold = element["bold"] === true;
    const italic = element["italic"] === true;
    const key = `${family}|${bold}|${italic}`;
    const known = uses.get(key) ?? { family, bold, italic, extended: false };
    known.extended ||= BEYOND_LATIN.test(element.value);
    uses.set(key, known);
  };
  const walk = (list: CanvasElement[]) => {
    for (const element of list) {
      if (element.valueList) walk(element.valueList);
      else if (element.type !== "image" && !element.trList) note(element);
      for (const row of element.trList ?? []) {
        for (const cell of row.tdList) walk(cell.value);
      }
    }
  };
  for (const content of Object.values(data)) {
    if (Array.isArray(content)) walk(content);
    else for (const list of Object.values(content ?? {})) walk(list);
  }
  return [...uses.values()];
}

function sampleOf({ family, bold, italic, extended }: FontUse): [face: string, text: string] {
  const face = `${italic ? "italic " : ""}${bold ? "bold " : ""}16px "${family}"`;
  return [face, extended ? "a\u0101" : "a"];
}

function loadUse(use: FontUse): Promise<unknown> {
  registerFamily(use.family);
  return document.fonts.load(...sampleOf(use)).catch(() => undefined);
}

function isLoaded(use: FontUse): boolean {
  registerFamily(use.family);
  return document.fonts.check(...sampleOf(use));
}

function wholeFamily(family: string): FontUse[] {
  return [false, true].flatMap((bold) =>
    [false, true].map((italic) => ({ family, bold, italic, extended: false })),
  );
}

function withFonts(uses: FontUse[], action: () => void) {
  const missing = uses.filter((use) => !isLoaded(use));
  if (missing.length === 0) action();
  else void Promise.all(missing.map(loadUse)).then(action);
}

export function loadDocumentFonts(data: CanvasData, defaultFont: string): Promise<unknown> {
  return Promise.all(fontsUsed(data, defaultFont).map(loadUse));
}

export function loadFontsForTyping(data: CanvasData, defaultFont: string): Promise<unknown> {
  const families = new Set(fontsUsed(data, defaultFont).map((use) => use.family));
  return Promise.all([...families].flatMap(wholeFamily).map(loadUse));
}

export function withFamily(family: string, action: () => void) {
  withFonts(wholeFamily(family), action);
}

export function withFontsOf(elements: CanvasElement[], defaultFont: string, action: () => void) {
  withFonts(fontsUsed({ main: elements }, defaultFont), action);
}

function isBeyondLatin({ family, unicodeRange }: FontFace): boolean {
  return registered.has(family.replace(/^["']|["']$/g, "")) && /^U\+0*1/i.test(unicodeRange);
}

export function whenRareLettersArrive(onArrived: () => void): () => void {
  const listen = (event: FontFaceSetLoadEvent) => {
    if (event.fontfaces.some(isBeyondLatin)) onArrived();
  };
  document.fonts.addEventListener("loadingdone", listen);
  return () => document.fonts.removeEventListener("loadingdone", listen);
}
