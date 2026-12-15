import type { QueryClient } from "@tanstack/react-query";

import { meQueryOptions } from "@/app/session";
import { toast } from "@/components/ui/toast-manager";
import { clearListSearches } from "@/shared/lib/list-memory-store";

const meHash = JSON.stringify(meQueryOptions.queryKey);
const authConfigQueryKeyWithoutGeneratedImport = ["/api/v1/auth/config"];
const observedByLoginPageNeverPurged = new Set([
  meHash,
  JSON.stringify(authConfigQueryKeyWithoutGeneratedImport),
]);

const sessionStateOutsideQueryCacheResets = new Set<() => void>();

export function onSessionReset(reset: () => void): void {
  sessionStateOutsideQueryCacheResets.add(reset);
}

export function removeUserQueries(
  queryClient: QueryClient,
  keep: readonly (readonly unknown[])[] = [],
): void {
  sessionStateOutsideQueryCacheResets.forEach((reset) => reset());
  const kept = new Set([
    ...observedByLoginPageNeverPurged,
    ...keep.map((key) => JSON.stringify(key)),
  ]);
  queryClient.removeQueries({ predicate: (query) => !kept.has(query.queryHash) });
}

function clearTenantDocumentsFromEditorStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("wordcraft/")) localStorage.removeItem(key);
    }
    indexedDB.deleteDatabase("wordcraft");
  } catch {}
}

export async function resetSessionCache(queryClient: QueryClient): Promise<void> {
  toast.closeAll();
  queryClient.getMutationCache().clear();
  clearTenantDocumentsFromEditorStorage();
  clearListSearches();
  removeUserQueries(queryClient);
  await queryClient.resetQueries({ queryKey: meQueryOptions.queryKey });
}
