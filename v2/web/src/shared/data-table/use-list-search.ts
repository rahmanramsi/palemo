// URL-driven list state (UX §9.2–9.3): `cursor` + `limit` + filters live in the route's search
// params. Changing filters, sort or limit clears `cursor` (back to the first page); a 400
// `invalid_cursor` drops `cursor` automatically.
import { useLingui } from "@lingui/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

import { isInvalidCursorError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import { defaultPageSize, isPageSize, type PageSize } from "@/shared/lib/search";

type SearchRecord = Record<string, unknown>;
// Shared helpers work on whatever route is current, so the typed router search is erased here.
type SearchUpdater = (prev: SearchRecord) => SearchRecord;

export type ListSearch = {
  cursor: string | undefined;
  limit: PageSize;
  /** Go to the page addressed by an API cursor (`next_cursor` / `prev_cursor`). */
  goToCursor: (cursor: string | null) => void;
  /** Change the page size; returns to the first page. */
  setLimit: (limit: PageSize) => void;
  /**
   * Patch filters/sort; returns to the first page. `undefined` removes a param.
   * Use `replace: true` for keystroke-driven changes (debounced search box).
   */
  setFilters: (patch: SearchRecord, options?: { replace?: boolean }) => void;
  /** Remove the given filter keys (the "Clear filters" action) and return to the first page. */
  clearFilters: (keys: readonly string[]) => void;
};

/** Reads and updates the current route's list search params. */
export function useListSearch(): ListSearch {
  const search = useSearch({ strict: false }) as SearchRecord;
  const navigate = useNavigate();

  const update = (updater: SearchUpdater, replace: boolean) => {
    void navigate({ to: ".", search: updater as never, replace, resetScroll: false });
  };

  const cursor = typeof search["cursor"] === "string" ? search["cursor"] : undefined;
  const limit = isPageSize(search["limit"]) ? search["limit"] : defaultPageSize;

  return {
    cursor,
    limit,
    goToCursor: (next) => update((prev) => ({ ...prev, cursor: next ?? undefined }), false),
    setLimit: (nextLimit) =>
      update((prev) => ({ ...prev, limit: nextLimit, cursor: undefined }), false),
    setFilters: (patch, options) =>
      update((prev) => ({ ...prev, ...patch, cursor: undefined }), options?.replace ?? false),
    clearFilters: (keys) =>
      update((prev) => {
        const next: SearchRecord = { ...prev, cursor: undefined };
        for (const key of keys) next[key] = undefined;
        return next;
      }, false),
  };
}

/**
 * Resets to the first page when the list query fails with 400 `invalid_cursor` (stale or foreign
 * cursor) and says so in a polite info toast. Call it with the list query's `error`; the query
 * must not retry that error (it doesn't: the QueryClient never retries 4xx).
 */
export function useInvalidCursorReset(error: unknown): void {
  const navigate = useNavigate();
  const { i18n } = useLingui();
  const invalid = isInvalidCursorError(error);
  const notify = useEffectEvent(() => {
    toast.add({ type: "info", title: i18n._(problemMessage(error)) });
  });
  useEffect(() => {
    if (!invalid) return;
    notify();
    const dropCursor: SearchUpdater = (prev) => ({ ...prev, cursor: undefined });
    void navigate({ to: ".", search: dropCursor as never, replace: true, resetScroll: false });
  }, [invalid, navigate]);
}
