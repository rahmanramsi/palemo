// Remembers the last search (filters, query, page) of a list route for this tab, so a detail
// page's breadcrumb / parent link returns to the list as the user left it (D-20). Session storage
// only (per tab, cleared with it, and on sign-out / sign-in: clearListSearches in
// list-memory-store.ts); filters only, never record data. The target route validates the recalled
// search again like any URL.
import { useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

import { LIST_SEARCH_PREFIX as PREFIX } from "@/shared/lib/list-memory-store";

// URL-driven overlays (dialogs, sheets: README §3) are never part of a remembered list state:
// following a breadcrumb back to the list must not reopen "Create division" (F-r3-020).
const OVERLAY_PARAMS = new Set([
  "new",
  "edit",
  "about",
  "actual",
  "event",
  "people",
  "rename",
  "supervisors",
  "task",
  "team",
]);

function withoutOverlays(searchStr: string, only?: readonly string[]): string {
  const params = new URLSearchParams(searchStr);
  for (const key of [...params.keys()])
    if (OVERLAY_PARAMS.has(key) || (only && !only.includes(key))) params.delete(key);
  const out = params.toString();
  return out ? `?${out}` : "";
}

/**
 * Call in a list page: stores its current search under its pathname. `only`: the list's own
 * params, when another page shares the pathname (the Divisions list and a division's Objectives,
 * both /division) so that page's params are never recalled as list state.
 */
export function useRememberListSearch(only?: readonly string[]) {
  const { pathname, search } = useLocation({
    select: (l) => ({ pathname: l.pathname, search: l.searchStr }),
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(PREFIX + pathname, withoutOverlays(search, only));
    } catch {
      // Storage unavailable (private mode, quota): the crumb falls back to the plain list.
    }
    // `only` is a module constant at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);
}

/**
 * The remembered search of `pathname` as an object (for a Link's `search`), or `fallback` when
 * the list was not opened in this tab.
 */
export function recallListSearch<T extends object>(pathname: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(PREFIX + pathname);
    if (!raw) return fallback;
    const params = new URLSearchParams(withoutOverlays(raw));
    const out: Record<string, unknown> = {};
    for (const [key, value] of params) {
      // The router writes non-string values as JSON (numbers, booleans).
      try {
        out[key] = JSON.parse(value);
      } catch {
        out[key] = value;
      }
    }
    return out as T;
  } catch {
    return fallback;
  }
}
