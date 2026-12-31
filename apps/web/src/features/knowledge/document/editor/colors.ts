type Rgb = readonly [number, number, number];

const NAMED: Readonly<Record<string, string>> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  lime: "#00ff00",
  blue: "#0000ff",
  yellow: "#ffff00",
  aqua: "#00ffff",
  cyan: "#00ffff",
  fuchsia: "#ff00ff",
  magenta: "#ff00ff",
  silver: "#c0c0c0",
  gray: "#808080",
  grey: "#808080",
  maroon: "#800000",
  olive: "#808000",
  green: "#008000",
  purple: "#800080",
  teal: "#008080",
  navy: "#000080",
  orange: "#ffa500",
};

const SMALLEST_VISIBLE_ALPHA = 0.1;
const WHITE_TEXT = "#ffffff";
const BLACK_TEXT = "#000000";
const LIGHT_SURFACE = 0.6;
const DARK_SURFACE = 0.05;
const READABLE = 4.6;
const DARKEST_INK_ON_DARK = READABLE * (DARK_SURFACE + 0.05) - 0.05;
const LIGHTEST_INK_ON_LIGHT = (LIGHT_SURFACE + 0.05) / READABLE - 0.05;
const DARK_THEME_FILL = 0.03;

const hexColor = /^#[0-9a-f]{6}$/;

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && hexColor.test(value);

const toHex = (channels: readonly number[]) =>
  `#${channels
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

function channelOf(text: string): number {
  return text.endsWith("%") ? Number.parseFloat(text) * 2.55 : Number.parseFloat(text);
}

export function hexOf(css: string | null | undefined): string | null {
  const value = css?.trim().toLowerCase() ?? "";
  if (hexColor.test(value)) return value;
  const named = NAMED[value];
  if (named) return named;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
  if (short)
    return `#${short
      .slice(1)
      .map((c) => c + c)
      .join("")}`;
  const parts = /^rgba?\(([^)]+)\)$/
    .exec(value)?.[1]
    ?.split(/[\s,/]+/)
    .filter(Boolean);
  if (!parts || parts.length < 3) return null;
  const alpha =
    parts[3] === undefined ? 1 : channelOf(parts[3]) / (parts[3].endsWith("%") ? 255 : 1);
  const channels = parts.slice(0, 3).map(channelOf);
  if (alpha < SMALLEST_VISIBLE_ALPHA || channels.some((c) => !Number.isFinite(c))) return null;
  return toHex(channels);
}

function linear(color: string): Rgb {
  const at = (start: number) => {
    const c = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [at(1), at(3), at(5)];
}

function fromLinear(channels: Rgb): string {
  return toHex(
    channels.map((c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)),
  );
}

const luminanceOf = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const luminance = (color: string) => luminanceOf(linear(color));

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function darkened(color: string, most: number): string {
  const channels = linear(color);
  const now = luminanceOf(channels);
  if (now <= most) return color;
  const [r, g, b] = channels;
  const by = most / now;
  return fromLinear([r * by, g * by, b * by]);
}

function lightened(color: string, least: number): string {
  const channels = linear(color);
  const now = luminanceOf(channels);
  if (now >= least) return color;
  const by = (least - now) / (1 - now);
  const [r, g, b] = channels;
  return fromLinear([r + (1 - r) * by, g + (1 - g) * by, b + (1 - b) * by]);
}

export type Ink = { onLight: string; onDark: string };
export type Surface = { kind: "light" | "dark" | "mid"; text: string; darkFill: string };

function remembered<T>(make: (color: string) => T): (color: string) => T {
  const known = new Map<string, T>();
  return (color) => {
    const seen = known.get(color);
    if (seen !== undefined) return seen;
    const made = make(color);
    known.set(color, made);
    return made;
  };
}

export const inkOf = remembered<Ink>((color) => ({
  onLight: darkened(color, LIGHTEST_INK_ON_LIGHT),
  onDark: lightened(color, DARKEST_INK_ON_DARK),
}));

export const surfaceOf = remembered<Surface>((color) => {
  const light = luminance(color);
  return {
    kind: light >= LIGHT_SURFACE ? "light" : light <= DARK_SURFACE ? "dark" : "mid",
    text: contrast(color, BLACK_TEXT) >= contrast(color, WHITE_TEXT) ? BLACK_TEXT : WHITE_TEXT,
    darkFill: darkened(color, DARK_THEME_FILL),
  };
});

const DARKEST_ORDINARY_TEXT = 0.05;
const GRAY_SPREAD = 24;

function isGray(color: string): boolean {
  const channels = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
  return Math.max(...channels) - Math.min(...channels) <= GRAY_SPREAD;
}

export function pastedInk(css: string | null | undefined): string | null {
  const color = hexOf(css);
  return color && isGray(color) && luminance(color) <= DARKEST_ORDINARY_TEXT ? null : color;
}

const NEARLY_WHITE = 0.97;

export function pastedFill(css: string | null | undefined): string | null {
  const color = hexOf(css);
  return color && luminance(color) >= NEARLY_WHITE ? null : color;
}
