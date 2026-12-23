const MAX_TASKS = 20;
const MAX_VERSIONS = 200;
const flushers = new Map<string, () => Promise<boolean>>();
const ownSaves = new Map<string, Map<number, number>>();

export function registerPendingText(taskId: string, flush: () => Promise<boolean>): () => void {
  flushers.set(taskId, flush);
  return () => {
    if (flushers.get(taskId) === flush) flushers.delete(taskId);
  };
}

function dropOldest<K>(map: Map<K, unknown>, max: number) {
  while (map.size > max) {
    const oldest = map.keys().next();
    if (oldest.done) return;
    map.delete(oldest.value);
  }
}

export function noteOwnTextSave(taskId: string, from: number, to: number): void {
  const versions = ownSaves.get(taskId) ?? new Map<number, number>();
  ownSaves.delete(taskId);
  ownSaves.set(taskId, versions);
  if (to > from) versions.set(from, to);
  dropOldest(versions, MAX_VERSIONS);
  dropOldest(ownSaves, MAX_TASKS);
}

export function versionAfterOwnTextSaves(taskId: string, version: number): number {
  const versions = ownSaves.get(taskId);
  let current = version;
  for (let next = versions?.get(current); next !== undefined; next = versions?.get(current)) {
    current = next;
  }
  return current;
}

export async function settlePendingText(taskId: string, version: number): Promise<number> {
  await flushers.get(taskId)?.();
  return versionAfterOwnTextSaves(taskId, version);
}
