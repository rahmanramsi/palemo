export function waitingSecondsOf(
  item: { status: string; submitted_at: string; waiting_seconds: number },
  now: number = Date.now(),
): number {
  if (item.status !== "pending") return item.waiting_seconds;
  const submitted = new Date(item.submitted_at).getTime();
  return Number.isNaN(submitted) ? item.waiting_seconds : Math.max(0, (now - submitted) / 1000);
}

const twoDaysSeconds = 2 * 86_400;

export function isLongWait(seconds: number): boolean {
  return seconds >= twoDaysSeconds;
}

export function formatNameList(locale: string, names: readonly string[]): string {
  try {
    return new Intl.ListFormat(locale, { type: "disjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
