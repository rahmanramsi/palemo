import type { QueryClient } from "@tanstack/react-query";

import { meQueryOptions } from "@/app/session";
import { forgetAllDrafts } from "@/features/collaboration/comment-draft";
import { clearRecentPages } from "@/app/shell/recent-pages/store";
import { clearSpaces } from "@/app/shell/spaces/memory";
import { toast } from "@/components/ui/toast-manager";
import { forgetChosenYear } from "@/shared/lib/chosen-year";
import { clearListSearches } from "@/shared/lib/list-memory-store";

const meHash = JSON.stringify(meQueryOptions.queryKey);
const authConfigQueryKeyWithoutGeneratedImport = ["/api/v1/auth/config"];
const observedByLoginPageNeverPurged = new Set([
  meHash,
  JSON.stringify(authConfigQueryKeyWithoutGeneratedImport),
]);

export function removeUserQueries(
  queryClient: QueryClient,
  keep: readonly (readonly unknown[])[] = [],
): void {
  clearRecentPages();
  clearSpaces();
  const kept = new Set([
    ...observedByLoginPageNeverPurged,
    ...keep.map((key) => JSON.stringify(key)),
  ]);
  queryClient.removeQueries({ predicate: (query) => !kept.has(query.queryHash) });
}

function clearTenantDocumentsFromEditorStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("ce-")) localStorage.removeItem(key);
    }
  } catch {}
}

export async function resetSessionCache(queryClient: QueryClient): Promise<void> {
  toast.closeAll();
  queryClient.getMutationCache().clear();
  clearTenantDocumentsFromEditorStorage();
  clearListSearches();
  forgetAllDrafts();
  forgetChosenYear();
  removeUserQueries(queryClient);
  await queryClient.resetQueries({ queryKey: meQueryOptions.queryKey });
}
