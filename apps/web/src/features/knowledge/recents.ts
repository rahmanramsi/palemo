export const RECENTS_SHOWN = 5;

export function steadyOrder(before: readonly string[], now: readonly string[]): string[] {
  const present = new Set(now);
  const kept = before.filter((id) => present.has(id));
  const known = new Set(kept);
  return [...now.filter((id) => !known.has(id)), ...kept];
}

export function shownRecents<T extends { id: string }>(
  items: readonly T[],
  pinned: ReadonlySet<string>,
  before: readonly string[],
): T[] {
  const latest = items.filter((item) => !pinned.has(item.id.toLowerCase())).slice(0, RECENTS_SHOWN);
  const byId = new Map(latest.map((item) => [item.id, item]));
  return steadyOrder(
    before,
    latest.map((item) => item.id),
  ).flatMap((id) => byId.get(id) ?? []);
}
