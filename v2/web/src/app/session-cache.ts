// Purging the previous user's cached data (spec 05: nothing of a previous session stays in memory;
// AGENTS.md tenant isolation). Used on sign-out, on a global 401 and on sign-in.
import type { QueryClient } from "@tanstack/react-query";

import { meQueryOptions } from "@/app/session";
import { clearListSearches } from "@/shared/lib/list-memory-store";

const meHash = JSON.stringify(meQueryOptions.queryKey);
// Public, user-independent data that /login itself observes. Removing it while the freshly mounted
// login page watches it leaves that observer on a detached query, stuck on "Loading…" (W5 fix).
// Literal key of getGetAuthConfigQueryKey(), so the generated session module stays out of the entry.
const publicHashes = new Set([meHash, JSON.stringify(["/api/v1/auth/config"])]);

// Session state kept outside the Query cache (lazy modules, e.g. the open pages) registers here.
const resetHooks = new Set<() => void>();

/** Run `reset` whenever the session cache is purged (sign-out, 401, sign-in). */
export function onSessionReset(reset: () => void): void {
  resetHooks.add(reset);
}

/**
 * Remove every cached query except /me and public sign-in config, and the session state registered
 * with onSessionReset (the caller resets /me). `keep`:
 * keys the current page still observes; the caller removes them after navigating away (an observed
 * query that is removed refetches on the next render).
 */
export function removeUserQueries(
  queryClient: QueryClient,
  keep: readonly (readonly unknown[])[] = [],
): void {
  resetHooks.forEach((reset) => reset());
  const kept = new Set([...publicHashes, ...keep.map((key) => JSON.stringify(key))]);
  queryClient.removeQueries({ predicate: (query) => !kept.has(query.queryHash) });
}

/**
 * The knowledge document editor (Wordcraft, same origin) keeps its preferences with the recent
 * document titles in localStorage (`wordcraft/…`) and recovery copies in IndexedDB "wordcraft".
 * Tenant documents must not stay in the browser after sign-out.
 */
function clearEditorStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("wordcraft/")) localStorage.removeItem(key);
    }
    indexedDB.deleteDatabase("wordcraft");
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/**
 * Drop everything of the previous user: pending/finished mutations, every query, the remembered
 * list searches (they can hold search terms), the open pages, and /me. /me is
 * reset (not removed) so the session observer sees "no user" at once; its refetch answers 401,
 * which is expected on /login. Call it after navigating to /login, so the 401 handler skips it.
 */
export async function resetSessionCache(queryClient: QueryClient): Promise<void> {
  queryClient.getMutationCache().clear();
  clearEditorStorage();
  clearListSearches();
  removeUserQueries(queryClient);
  await queryClient.resetQueries({ queryKey: meQueryOptions.queryKey });
}
