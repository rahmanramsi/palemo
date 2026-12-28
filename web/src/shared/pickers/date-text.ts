export type DateOrder = "dmy" | "mdy";

export function dateOrder(locale: string): DateOrder {
  return locale.startsWith("en") ? "mdy" : "dmy";
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function isRealDate(y: number, m: number, d: number): boolean {
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1) return false;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= daysInMonth;
}

export function toIsoDate(y: number, m: number, d: number): string | null {
  return isRealDate(y, m, d) ? `${pad(y, 4)}-${pad(m)}-${pad(d)}` : null;
}

export function isoDateParts(value: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!m) return null;
  const parts: [number, number, number] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return isRealDate(...parts) ? parts : null;
}

const monthNumbersByLocale = new Map<string, Map<string, number>>();

const normalizeMonthName = (name: string) => name.toLocaleLowerCase().replace(/\./gu, "");

function monthNumbers(locale: string): Map<string, number> {
  let numbers = monthNumbersByLocale.get(locale);
  if (numbers) return numbers;
  numbers = new Map();
  for (const tag of [locale, "en"]) {
    for (const month of ["short", "long"] as const) {
      const names = new Intl.DateTimeFormat(tag, { month, timeZone: "UTC" });
      for (let index = 0; index < 12; index++) {
        const name = normalizeMonthName(names.format(Date.UTC(2000, index, 1)));
        if (!numbers.has(name)) numbers.set(name, index + 1);
      }
    }
  }
  monthNumbersByLocale.set(locale, numbers);
  return numbers;
}

function parseNamedMonth(text: string, locale: string): string | null | undefined {
  const dayFirst = /^(\d{1,2})\s*([\p{L}.]+)\s*,?\s*(\d{4})$/u.exec(text);
  const monthFirst = /^([\p{L}.]+)\s*(\d{1,2})\s*,?\s*(\d{4})$/u.exec(text);
  const parts = dayFirst
    ? { day: dayFirst[1], month: dayFirst[2], year: dayFirst[3] }
    : monthFirst
      ? { day: monthFirst[2], month: monthFirst[1], year: monthFirst[3] }
      : null;
  if (!parts) return undefined;
  const typed = normalizeMonthName(parts.month!);
  const numbers = monthNumbers(locale);
  const month =
    numbers.get(typed) ?? (typed.length >= 3 ? numbers.get(typed.slice(0, 3)) : undefined);
  return month ? toIsoDate(Number(parts.year), month, Number(parts.day)) : null;
}

export function parseDateText(text: string, order: DateOrder, locale = "en"): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/u.exec(trimmed);
  if (iso) return toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = parseNamedMonth(trimmed, locale);
  if (named !== undefined) return named;
  const m = /^(\d{1,2})[/.\-\s]+(\d{1,2})[/.\-\s]+(\d{4})$/u.exec(trimmed);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const y = Number(m[3]);
  return order === "dmy" ? toIsoDate(y, b, a) : toIsoDate(y, a, b);
}
