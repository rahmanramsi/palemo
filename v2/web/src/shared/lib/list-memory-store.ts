// Storage key and sign-out cleanup of the remembered list searches (list-memory.ts). Its own module
// so the entry chunk (session-cache.ts) does not pull in the list-memory read/write code.
export const LIST_SEARCH_PREFIX = "palemo:list-search:";

/** Forget every remembered list search (sign-out, sign-in): no previous user's query terms stay. */
export function clearListSearches() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(LIST_SEARCH_PREFIX)) sessionStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing was stored.
  }
}
