export const LIST_SEARCH_PREFIX = "palemo:list-search:";

export function clearListSearches() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(LIST_SEARCH_PREFIX)) sessionStorage.removeItem(key);
  } catch {}
}
