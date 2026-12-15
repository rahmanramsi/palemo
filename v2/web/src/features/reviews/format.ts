const cache = new Map<string, Intl.NumberFormat>();

const waitingSteps: [Intl.NumberFormatOptions["unit"], number][] = [
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

function waitingParts(seconds: number): { unit: Intl.NumberFormatOptions["unit"]; value: number } {
  let amount = seconds / 60;
  for (const [unit, size] of waitingSteps) {
    const rounded = Math.max(1, Math.round(amount));
    if (rounded < size) return { unit, value: rounded };
    amount /= size;
  }
  return { unit: "year", value: Math.round(amount) };
}

export function formatWaiting(locale: string, seconds: number): string {
  const { unit, value } = waitingParts(seconds);
  const key = `${locale}|${unit ?? ""}`;
  let nf = cache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" });
    cache.set(key, nf);
  }
  return nf.format(value);
}

export function waitingSecondsOf(
  item: { status: string; submitted_at: string; waiting_seconds: number },
  now: number = Date.now(),
): number {
  if (item.status !== "pending") return item.waiting_seconds;
  const submitted = new Date(item.submitted_at).getTime();
  return Number.isNaN(submitted) ? item.waiting_seconds : Math.max(0, (now - submitted) / 1000);
}

const shownAsTwoDaysFromSeconds = 1.5 * 86_400;

export function isLongWait(seconds: number): boolean {
  return seconds >= shownAsTwoDaysFromSeconds;
}

export function formatNameList(locale: string, names: readonly string[]): string {
  try {
    return new Intl.ListFormat(locale, { type: "disjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
