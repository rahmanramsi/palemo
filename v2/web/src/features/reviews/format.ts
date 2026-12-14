// Duration text for the queue's waiting time ("5 hours", "3 days"). Locale-aware Intl unit format,
// largest whole unit; no Intl.DurationFormat (not available in every supported browser).

const cache = new Map<string, Intl.NumberFormat>();

export function formatWaiting(locale: string, seconds: number): string {
  let unit: Intl.NumberFormatOptions["unit"] = "minute";
  let value = Math.max(1, Math.floor(seconds / 60));
  if (seconds >= 2 * 86_400) {
    unit = "day";
    value = Math.floor(seconds / 86_400);
  } else if (seconds >= 3600) {
    unit = "hour";
    value = Math.floor(seconds / 3600);
  }
  const key = `${locale}|${unit ?? ""}`;
  let nf = cache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" });
    cache.set(key, nf);
  }
  return nf.format(value);
}

/** Pending for 2 days or longer: highlighted in the queue (oldest first). */
export function isLongWait(seconds: number): boolean {
  return seconds >= 2 * 86_400;
}

/** "A, B or C" in the active locale. */
export function formatNameList(locale: string, names: readonly string[]): string {
  try {
    return new Intl.ListFormat(locale, { type: "disjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
