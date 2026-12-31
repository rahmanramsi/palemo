import type { Mark, Schema } from "@tiptap/pm/model";

import { alignments, type Alignment } from "@/features/knowledge/document/editor/canonical";
import { pastedFill, pastedInk } from "@/features/knowledge/document/editor/colors";
import { storedHref } from "@/features/knowledge/document/editor/link-address";

export type Look = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  script: "subscript" | "superscript" | null;
  color: string | null;
  fill: string | null;
  href: string | null;
  align: Alignment | null;
  keepsSpaces: boolean;
};

export const plainLook: Look = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  script: null,
  color: null,
  fill: null,
  href: null,
  align: null,
  keepsSpaces: false,
};

export type Css = ReadonlyMap<string, string>;

export const HELD_STYLE = "data-style";

const styleInTag = /(<[a-z][^<>]*?\s)style(\s*=)/gi;

const styleSheet = /<style\b[^>]*>[\s\S]*?<\/style\s*>/gi;

export const holdStyles = (html: string): string =>
  html.replace(styleSheet, "").replace(styleInTag, `$1${HELD_STYLE}$2`);

export function cssOf(element: Element): Css {
  const css = new Map<string, string>();
  const style = element.getAttribute(HELD_STYLE) ?? element.getAttribute("style") ?? "";
  for (const rule of style.split(";")) {
    const colon = rule.indexOf(":");
    if (colon < 0) continue;
    css.set(
      rule.slice(0, colon).trim().toLowerCase(),
      rule
        .slice(colon + 1)
        .trim()
        .toLowerCase(),
    );
  }
  return css;
}

export function isHidden(css: Css): boolean {
  return (
    css.get("display") === "none" ||
    css.get("mso-hide") === "all" ||
    /^comment/.test(css.get("mso-element") ?? "")
  );
}

const PIXELS: Readonly<Record<string, number>> = { px: 1, pt: 96 / 72, in: 96, cm: 96 / 2.54 };

export function pixels(value: string | null | undefined): number | null {
  const [, amount, unit] = /^([\d.]+)(px|pt|in|cm)?$/.exec(value?.trim() ?? "") ?? [];
  const length = Number(amount) * (PIXELS[unit ?? "px"] ?? 1);
  return amount !== undefined && length > 0 ? Math.round(length) : null;
}

const colorInside = /#[0-9a-f]{3,8}|rgba?\([^)]*\)|^[a-z]+/;

export function backgroundOf(element: Element, css: Css): string | null {
  const background = css.get("background-color") ?? css.get("background");
  return pastedFill(
    background === undefined ? element.getAttribute("bgcolor") : colorInside.exec(background)?.[0],
  );
}

function alignmentOf(element: Element, css: Css, now: Alignment | null): Alignment | null {
  const value = css.get("text-align") ?? element.getAttribute("align")?.toLowerCase();
  if (value === undefined) return now;
  if (value === "end") return "right";
  return alignments.find((one) => one === value) ?? null;
}

const TAG_LOOK: Readonly<Record<string, Partial<Look>>> = {
  B: { bold: true },
  STRONG: { bold: true },
  I: { italic: true },
  EM: { italic: true },
  CITE: { italic: true },
  U: { underline: true },
  INS: { underline: true },
  S: { strike: true },
  STRIKE: { strike: true },
  DEL: { strike: true },
  CODE: { code: true },
  KBD: { code: true },
  SAMP: { code: true },
  TT: { code: true },
  SUB: { script: "subscript" },
  SUP: { script: "superscript" },
};

const INLINE = new Set(["SPAN", "FONT", "MARK", "A", ...Object.keys(TAG_LOOK)]);

function weightOf(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === "bold" || value === "bolder") return true;
  return value === "normal" || value === "lighter" ? false : Number(value) >= 600;
}

export function lookOf(element: Element, css: Css, now: Look): Look {
  const next: Look = { ...now, ...TAG_LOOK[element.tagName] };
  next.bold = weightOf(css.get("font-weight")) ?? next.bold;
  const slant = css.get("font-style");
  if (slant !== undefined) next.italic = slant === "italic" || slant === "oblique";
  const line = css.get("text-decoration") ?? css.get("text-decoration-line");
  if (line?.includes("underline")) next.underline = true;
  if (line?.includes("line-through")) next.strike = true;
  if (line?.startsWith("none") && element.tagName !== "SPAN") next.underline = false;
  const raised = css.get("vertical-align");
  if (raised === "sub") next.script = "subscript";
  else if (raised === "super") next.script = "superscript";
  else if (raised === "baseline") next.script = null;
  const ink = css.get("color") ?? element.getAttribute("color");
  if (ink !== null && ink !== undefined) next.color = pastedInk(ink);
  if (INLINE.has(element.tagName)) {
    const marker = css.get("mso-highlight");
    const isYellowByDefault = element.tagName === "MARK" && !css.has("background-color");
    next.fill = isYellowByDefault
      ? "#ffff00"
      : (pastedFill(marker) ?? backgroundOf(element, css) ?? next.fill);
  }
  const space = css.get("white-space");
  if (space !== undefined) next.keepsSpaces = space.startsWith("pre") || space === "break-spaces";
  if (element.tagName === "A") next.href = storedHref(element.getAttribute("href")) ?? next.href;
  next.align = alignmentOf(element, css, next.align);
  return next;
}

export function marksOf(schema: Schema, look: Look, isHeading: boolean): Mark[] {
  const marks: Mark[] = [];
  const add = (name: string, attrs?: Record<string, unknown>) => {
    const type = schema.marks[name];
    if (type) marks.push(type.create(attrs));
  };
  if (look.href) add("link", { href: look.href });
  if (look.fill) add("highlight", { color: look.fill });
  if (look.color && !look.href) add("textColor", { color: look.color });
  if (look.bold && !isHeading) add("bold");
  if (look.italic) add("italic");
  if (look.underline && !look.href) add("underline");
  if (look.strike) add("strike");
  if (look.script) add(look.script);
  if (look.code) add("code");
  return marks;
}
