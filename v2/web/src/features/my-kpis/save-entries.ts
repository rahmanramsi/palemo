import { createIdempotencyKey, isProblem } from "@/api/client";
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
) => Promise<unknown>;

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
): Promise<EntryProblem | null> {
  const { target, value, note } = entry;
  try {
    const staged = evidence && evidence.count > 0 ? await evidence.stage() : null;
    if (staged && staged.failed > 0) return { kind: "evidence_failed" };
    const body: KpiCheckinUpsert = {
      period_start: target.period.start,
      value,
      note,
      create_only: true,
      ...(staged ? { evidence: staged.evidence } : {}),
    };
    await send(target, body, keys.keyFor(target.key, body));
    return null;
  } catch (error) {
    if (isProblem(error, "checkin_exists")) return { kind: "taken" };
    if (isProblem(error, "evidence_required")) return { kind: "evidence_missing" };
    return { kind: "request", error };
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
}): Promise<{ saved: EntryTarget[]; failed: EntryTarget[] }> {
  const failed = new Set<string>();
  await eachAtMost(entries, SAVES_AT_ONCE, async (entry) => {
    const problem = await saveEntry(entry, evidenceOf(entry.target.key), keys, send);
    if (problem) failed.add(entry.target.key);
    onSettled(entry.target, problem);
  });
  const targets = entries.map((entry) => entry.target);
  return {
    saved: targets.filter((target) => !failed.has(target.key)),
    failed: targets.filter((target) => failed.has(target.key)),
  };
}
