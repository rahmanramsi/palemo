// Typed date text <-> `YYYY-MM-DD` for DateField (light: no date library, so it stays out of the
// calendar chunk). Numeric order follows the app language: `id` day/month/year, `en`
// month/day/year (UX §8.6 F-9). Date-only values never go through `Date`/`toISOString`, so the day
// never shifts with a time zone (F-11).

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

/** `YYYY-MM-DD` → [year, month, day] or null. */
export function isoDateParts(value: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!m) return null;
  const parts: [number, number, number] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return isRealDate(...parts) ? parts : null;
}

/** `YYYY-MM-DD` → "31/12/2026" (dmy) or "12/31/2026" (mdy); "" when empty or malformed. */
export function formatDateText(value: string, order: DateOrder): string {
  const parts = isoDateParts(value);
  if (!parts) return "";
  const [y, m, d] = parts;
  return order === "dmy" ? `${pad(d)}/${pad(m)}/${y}` : `${pad(m)}/${pad(d)}/${y}`;
}

/**
 * Typed text → `YYYY-MM-DD`; "" for empty text; null when it is not a real date. Accepts `/`, `.`,
 * `-` or spaces between 1–2 digit day/month and a 4-digit year in the locale order, and ISO
 * `YYYY-MM-DD` (pasted values).
 */
export function parseDateText(text: string, order: DateOrder): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/u.exec(trimmed);
  if (iso) return toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const m = /^(\d{1,2})[/.\-\s]+(\d{1,2})[/.\-\s]+(\d{4})$/u.exec(trimmed);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const y = Number(m[3]);
  return order === "dmy" ? toIsoDate(y, b, a) : toIsoDate(y, a, b);
}
