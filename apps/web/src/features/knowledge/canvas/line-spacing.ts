const GLYPH_BOX = 0.94;
const USUAL_RATIO = 1.1499;
const SINGLE_ROW_MARGIN = 1.21;

const WORD_LINE_RATIOS: Record<string, number> = {
  aptos: 1.28,
  calibri: 1.2207,
  "calibri light": 1.2207,
  cambria: 1.172,
  caladea: 1.172,
  candara: 1.2207,
  carlito: 1.2207,
  "comic sans ms": 1.3936,
  consolas: 1.1709,
  corbel: 1.2207,
  "courier new": 1.1328,
  garamond: 1.125,
  georgia: 1.1362,
  "segoe ui": 1.3301,
  tahoma: 1.207,
  "trebuchet ms": 1.1611,
  verdana: 1.2153,
};

export const LINE_SPACINGS = [1, 1.15, 1.5, 2, 2.5, 3];

function lineRatio(font: string): number {
  return WORD_LINE_RATIOS[font.toLowerCase()] ?? USUAL_RATIO;
}

export function rowMarginFor(font: string, multiple: number): number {
  return Math.round((1 + multiple * lineRatio(font) - GLYPH_BOX) * 1000) / 1000;
}

export function lineSpacingOf(font: string, rowMargin: number): number {
  if (Math.abs(rowMargin - SINGLE_ROW_MARGIN) < 0.002) return 1;
  return Math.round(((rowMargin - 1 + GLYPH_BOX) / lineRatio(font)) * 100) / 100;
}
