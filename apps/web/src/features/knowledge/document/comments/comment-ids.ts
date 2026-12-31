const MAY_STILL_ARRIVE_MS = 10 * 60_000;
const PREFIX = "pc-";

export function newCommentId(now: number = Date.now()): string {
  return `${PREFIX}${now.toString(36)}-${crypto.randomUUID()}`;
}

export function commentMadeAt(id: string): number | null {
  const time = /^pc-([0-9a-z]{6,10})-/u.exec(id)?.[1];
  return time === undefined ? null : Number.parseInt(time, 36);
}

export type KnownThreads = { askedAt: number; ids: ReadonlySet<string> };

export function marksToRemove(
  marks: Iterable<string>,
  known: KnownThreads | null,
  deleted: ReadonlySet<string>,
  openedAt: number,
  keep: string | null,
): string[] {
  return [...marks].filter((id) => {
    if (id === keep) return false;
    if (deleted.has(id)) return true;
    if (!known || known.askedAt <= openedAt || known.ids.has(id)) return false;
    const madeAt = commentMadeAt(id);
    return madeAt === null || known.askedAt - madeAt > MAY_STILL_ARRIVE_MS;
  });
}

const ANCHOR_MAX = 160;

export function anchorText(text: string): string {
  return [...text.replace(/\s+/gu, " ").trim()].slice(0, ANCHOR_MAX).join("").trim();
}
