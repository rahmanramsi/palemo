import { useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

import { navigationOrigins } from "@/app/navigation-origin";
import { LIST_SEARCH_PREFIX as PREFIX } from "@/shared/lib/list-memory-store";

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

const originValues = new Set<string>(navigationOrigins);

const isNavigationOrigin = (key: string, value: string | null) =>
  key === "from" && value !== null && originValues.has(value);

function withoutOverlays(searchStr: string, listOwnParams?: readonly string[]): string {
  const params = new URLSearchParams(searchStr);
  for (const key of [...params.keys()])
    if (
      OVERLAY_PARAMS.has(key) ||
      isNavigationOrigin(key, params.get(key)) ||
      (listOwnParams && !listOwnParams.includes(key))
    )
      params.delete(key);
  const out = params.toString();
  return out ? `?${out}` : "";
}

export function useRememberListSearch(listOwnParams?: readonly string[]) {
  const { pathname, search } = useLocation({
    select: (l) => ({ pathname: l.pathname, search: l.searchStr }),
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(PREFIX + pathname, withoutOverlays(search, listOwnParams));
    } catch {}
  }, [pathname, search, listOwnParams]);
}

export function recallListSearch<T extends object>(pathname: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(PREFIX + pathname);
    if (!raw) return fallback;
    const params = new URLSearchParams(withoutOverlays(raw));
    const out: Record<string, unknown> = {};
    for (const [key, value] of params) {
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
