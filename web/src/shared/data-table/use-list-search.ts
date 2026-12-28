import { useLingui } from "@lingui/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

import { isInvalidCursorError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import { defaultPageSize, isPageSize, type PageSize } from "@/shared/lib/search";

type SearchRecord = Record<string, unknown>;
type SearchUpdater = (prev: SearchRecord) => SearchRecord;

export type ListSearch = {
  cursor: string | undefined;
  limit: PageSize;
  goToCursor: (cursor: string | null) => void;
  setLimit: (limit: PageSize) => void;
  setFilters: (patch: SearchRecord, options?: { replace?: boolean }) => void;
  clearFilters: (keys: readonly string[]) => void;
};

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
