import { createIdempotencyKey, isProblem } from "@/api/client";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiCheckinUpsert } from "@/api/generated/model/kpiCheckinUpsert";
import type { KpiEvidenceDraft } from "@/api/generated/model/kpiEvidenceDraft";
import type { EntryProblem, EntryTarget } from "@/features/my-kpis/entry-state";

export const SAVES_AT_ONCE = 3;

export type EntryEvidence = {
  count: number;
  stage: () => Promise<{ evidence: KpiEvidenceDraft[]; failed: number }>;
};

export type EntryToSave = { target: EntryTarget; value: number; note: string | null };

export type SendEntry = (
  target: EntryTarget,
  body: KpiCheckinUpsert,
  idempotencyKey: string,
) => Promise<KpiCheckin>;

export type SavedEntry = { target: EntryTarget; checkin: KpiCheckin };

type EntryResult = { checkin: KpiCheckin } | { problem: EntryProblem };

export type EntryKeys = { keyFor: (entry: string, body: KpiCheckinUpsert) => string };

export function createEntryKeys(create: () => string = createIdempotencyKey): EntryKeys {
  const known = new Map<string, { print: string; key: string }>();
  return {
    keyFor: (entry, body) => {
      const print = JSON.stringify(body);
      const current = known.get(entry);
      if (current?.print === print) return current.key;
      const key = create();
      known.set(entry, { print, key });
      return key;
    },
  };
}

async function eachAtMost<T>(
  items: readonly T[],
  atOnce: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
}

async function saveEntry(
  entry: EntryToSave,
  evidence: EntryEvidence | undefined,
  keys: EntryKeys,
  send: SendEntry,
): Promise<EntryResult> {
  const { target, value, note } = entry;
  try {
    const staged = evidence && evidence.count > 0 ? await evidence.stage() : null;
    if (staged && staged.failed > 0) return { problem: { kind: "evidence_failed" } };
    const body: KpiCheckinUpsert = {
      period_start: target.period.start,
      value,
      note,
      create_only: true,
      ...(staged ? { evidence: staged.evidence } : {}),
    };
    return { checkin: await send(target, body, keys.keyFor(target.key, body)) };
  } catch (error) {
    if (isProblem(error, "checkin_exists")) return { problem: { kind: "taken" } };
    if (isProblem(error, "evidence_required")) return { problem: { kind: "evidence_missing" } };
    return { problem: { kind: "request", error } };
  }
}

export async function saveEntries({
  entries,
  evidenceOf,
  keys,
  send,
  onSettled,
}: {
  entries: readonly EntryToSave[];
  evidenceOf: (key: string) => EntryEvidence | undefined;
  keys: EntryKeys;
  send: SendEntry;
  onSettled: (target: EntryTarget, problem: EntryProblem | null) => void;
}): Promise<{ saved: SavedEntry[]; failed: EntryTarget[] }> {
  const results = new Map<string, EntryResult>();
  await eachAtMost(entries, SAVES_AT_ONCE, async (entry) => {
    const result = await saveEntry(entry, evidenceOf(entry.target.key), keys, send);
    results.set(entry.target.key, result);
    onSettled(entry.target, "problem" in result ? result.problem : null);
  });
  const saved: SavedEntry[] = [];
  const failed: EntryTarget[] = [];
  for (const { target } of entries) {
    const result = results.get(target.key);
    if (result && "checkin" in result) saved.push({ target, checkin: result.checkin });
    else failed.push(target);
  }
  return { saved, failed };
}

export async function undoEntries(
  saved: readonly SavedEntry[],
  remove: (checkin: KpiCheckin) => Promise<unknown>,
): Promise<{ error: unknown } | null> {
  let failure: { error: unknown } | null = null;
  await eachAtMost(saved, SAVES_AT_ONCE, async ({ checkin }) => {
    try {
      await remove(checkin);
    } catch (error) {
      failure ??= { error };
    }
  });
  return failure;
}
