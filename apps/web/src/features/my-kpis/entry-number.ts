import { NUMBER_LIMIT } from "@/features/objectives/schemas";

export type EntryNumberProblem = "format" | "range";

export type EntryNumber =
  | { kind: "empty" }
  | { kind: "number"; value: number; ambiguous: boolean }
  | { kind: "problem"; problem: EntryNumberProblem };

type Separator = "." | ",";
type Reading = { digits: string; ambiguous: boolean };

const SPACES = /[\s\u00a0\u202f]+/gu;
const SPACE_GROUPED = /^\d{1,3}( \d{3})+(?=$|[.,])/u;

function decimalSeparator(locale: string): Separator {
  const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal");
  return part?.value === "," ? "," : ".";
}

function isGrouped(text: string, separator: Separator): boolean {
  const [first = "", ...rest] = text.split(separator);
  return /^\d{1,3}$/u.test(first) && rest.every((part) => /^\d{3}$/u.test(part));
}

function ungrouped(text: string): string {
  return text.replaceAll(/[.,]/gu, "");
}

function withBothSeparators(text: string): Reading | null {
  const decimal: Separator = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".";
  const group: Separator = decimal === "," ? "." : ",";
  const [whole = "", fraction = "", ...extra] = text.split(decimal);
  if (extra.length > 0 || fraction === "" || !isGrouped(whole, group)) return null;
  return { digits: `${ungrouped(whole)}.${fraction}`, ambiguous: false };
}

function withOneSeparator(text: string, separator: Separator, locale: string): Reading | null {
  const parts = text.split(separator);
  if (parts.length > 2) {
    return isGrouped(text, separator) ? { digits: ungrouped(text), ambiguous: false } : null;
  }
  const [whole = "", fraction = ""] = parts;
  if (fraction === "") return null;
  const decimal = `${whole === "" ? "0" : whole}.${fraction}`;
  const couldBeThousands = isGrouped(text, separator) && !whole.startsWith("0");
  if (!couldBeThousands) return { digits: decimal, ambiguous: false };
  return {
    digits: separator === decimalSeparator(locale) ? decimal : ungrouped(text),
    ambiguous: true,
  };
}

function read(text: string, locale: string): Reading | null {
  if (!/^[\d.,]*\d[\d.,]*$/u.test(text)) return null;
  const hasDot = text.includes(".");
  const hasComma = text.includes(",");
  if (hasDot && hasComma) return withBothSeparators(text);
  if (hasDot) return withOneSeparator(text, ".", locale);
  if (hasComma) return withOneSeparator(text, ",", locale);
  return { digits: text, ambiguous: false };
}

function withoutUnit(text: string, unit: string): string {
  const wanted = unit.trim().toLowerCase();
  if (wanted === "") return text;
  const lower = text.toLowerCase();
  if (lower.endsWith(wanted)) return text.slice(0, -wanted.length).trim();
  if (lower.startsWith(wanted)) return text.slice(wanted.length).trim();
  return text;
}

export function readEntryNumber(locale: string, text: string, unit = ""): EntryNumber {
  const normalized = text.replaceAll(SPACES, " ").trim();
  if (normalized === "") return { kind: "empty" };
  const bare = withoutUnit(normalized, unit);
  const signed = /^([-\u2212+]?) ?(.*)$/u.exec(bare);
  const sign = signed?.[1] ?? "";
  const body = signed?.[2] ?? "";
  const reading = read(
    body.replace(SPACE_GROUPED, (whole) => whole.replaceAll(" ", "")),
    locale,
  );
  if (!reading) return { kind: "problem", problem: "format" };
  const size = Number(reading.digits);
  if (!Number.isFinite(size) || size > NUMBER_LIMIT) return { kind: "problem", problem: "range" };
  const negative = sign === "-" || sign === "\u2212";
  return { kind: "number", value: negative ? 0 - size : size, ambiguous: reading.ambiguous };
}

export type PastedCells =
  { kind: "single" } | { kind: "columns" } | { kind: "column"; cells: string[] };

export function readPaste(text: string): PastedCells {
  const lines = text.replace(/(\r\n|\r|\n)+$/u, "").split(/\r\n|\r|\n/u);
  if (lines.some((line) => line.includes("\t"))) return { kind: "columns" };
  if (lines.length === 1) return { kind: "single" };
  return { kind: "column", cells: lines.map((line) => line.trim()) };
}
