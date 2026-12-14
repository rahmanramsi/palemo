// Division lookup for LABELS: ONE `GET /divisions?limit=100` request shared by every component
// (same query key), never one request per row; `truncated` says when there are more than 100.
// Pickers do not list this page: they search the server (`useDivisionSearch`, F-6), see
// `DivisionSelectControl` in src/shared/pickers/division-select.tsx.
import { keepPreviousData } from "@tanstack/react-query";

import {
  useGetDivision,
  useListDivisions,
} from "@/api/generated/endpoints/organization/organization";
import type { DivisionList } from "@/api/generated/model/divisionList";
import type { DivisionPermissions } from "@/api/generated/model/divisionPermissions";

/** Contract maximum page size: the lookup reads one page of this size. */
export const LOOKUP_LIMIT = 100;
const params = { limit: LOOKUP_LIMIT } as const;
/** Names change rarely; mutations invalidate `getListDivisionsQueryKey()` anyway. */
const STALE_MS = 5 * 60_000;

export type DivisionOption = {
  id: string;
  name: string;
  /** Display-only flags of the division (absent for placeholders): filter write choices with them. */
  permissions?: DivisionPermissions;
};

/** Divisions whose display flag `flag` is exactly true (fail closed). The API re-checks on save. */
export function divisionsWhere(
  options: readonly DivisionOption[],
  flag: keyof DivisionPermissions,
): DivisionOption[] {
  return options.filter((d) => d.permissions?.[flag] === true);
}
export type DivisionLookup = {
  options: DivisionOption[];
  byId: ReadonlyMap<string, DivisionOption>;
  /** More than LOOKUP_LIMIT divisions exist; only the first page is known. */
  truncated: boolean;
};

// Module-level so React Query memoizes the selected result across renders.
function selectLookup(page: DivisionList): DivisionLookup {
  const options = page.items.map((d) => ({ id: d.id, name: d.name, permissions: d.permissions }));
  return {
    options,
    byId: new Map(options.map((o) => [o.id, o])),
    truncated: page.next_cursor !== null,
  };
}

/** Divisions the caller may read, ordered by name (API order). */
export function useDivisionLookup({ enabled = true }: { enabled?: boolean } = {}) {
  return useListDivisions(params, {
    query: { enabled, staleTime: STALE_MS, select: selectLookup },
  });
}

/**
 * The lookup for ONE record's division (detail pages only, never per row): archived divisions are
 * left out of `GET /divisions`, so a division missing from the loaded lookup is read by id (one
 * request, same cache entry as the division pages) and added. Still unknown when that fails
 * (403/404).
 */
export function useRecordDivisionLookup(divisionId: string) {
  const lookup = useDivisionLookup();
  const missing = lookup.data !== undefined && !lookup.data.byId.has(divisionId);
  const single = useGetDivision(divisionId, { query: { enabled: missing, retry: false } });
  const record = missing ? single.data : undefined;
  const data: DivisionLookup | undefined =
    lookup.data && record
      ? {
          ...lookup.data,
          byId: new Map(lookup.data.byId).set(record.id, {
            id: record.id,
            name: record.name,
            permissions: record.permissions,
          }),
        }
      : lookup.data;
  return { data, isPending: lookup.isPending || (missing && single.isPending) };
}

/** Division names for ids, skipping unknown ones (deleted or outside the first page). */
export function divisionNames(
  lookup: DivisionLookup | undefined,
  ids: readonly string[],
): string[] {
  if (!lookup) return [];
  return ids.flatMap((id) => {
    const d = lookup.byId.get(id);
    return d ? [d.name] : [];
  });
}

function selectOptions(page: DivisionList): DivisionOption[] {
  return selectLookup(page).options;
}

/**
 * Server search for division pickers (F-6): `q` + `limit`, run only while the list is open
 * (`enabled`); React Query aborts the superseded request. Same option shape as the lookup.
 */
export function useDivisionSearch(q: string, enabled: boolean, limit: number) {
  return useListDivisions(
    { limit, ...(q ? { q } : {}) },
    {
      query: {
        enabled,
        staleTime: STALE_MS,
        placeholderData: keepPreviousData,
        select: selectOptions,
      },
    },
  );
}

/**
 * Default division of a create form (UX §8.2 "Divisi default dari /me", IA-26): `preferred` (the
 * parent's or the URL's) when allowed, else the only allowed division, else the user's home
 * division (first team membership, else first supervised division) when allowed, else "".
 */
export function defaultDivisionId(
  options: readonly DivisionOption[],
  me: { member_division_ids: string[]; supervised_division_ids: string[] } | null | undefined,
  preferred?: string | undefined,
): string {
  const allowed = (id: string | undefined): id is string =>
    Boolean(id) && options.some((d) => d.id === id);
  if (allowed(preferred)) return preferred;
  if (options.length === 1) return options[0]?.id ?? "";
  const home = me?.member_division_ids[0] ?? me?.supervised_division_ids[0];
  return allowed(home) ? home : "";
}
