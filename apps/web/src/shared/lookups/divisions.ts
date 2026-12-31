import { keepPreviousData } from "@tanstack/react-query";

import {
  useGetDivision,
  useListDivisions,
} from "@/api/generated/endpoints/organization/organization";
import type { DivisionList } from "@/api/generated/model/divisionList";
import type { DivisionPermissions } from "@/api/generated/model/divisionPermissions";

export const LOOKUP_LIMIT = 100;
const params = { limit: LOOKUP_LIMIT } as const;
const DIVISION_NAMES_STALE_MS = 5 * 60_000;

export type DivisionOption = {
  id: string;
  name: string;
  prefix?: string;
  permissions?: DivisionPermissions;
};

export function divisionsWhere(
  options: readonly DivisionOption[],
  flag: keyof DivisionPermissions,
): DivisionOption[] {
  return options.filter((d) => d.permissions?.[flag] === true);
}
export type DivisionLookup = {
  options: DivisionOption[];
  byId: ReadonlyMap<string, DivisionOption>;
  truncated: boolean;
};

function selectLookup(page: DivisionList): DivisionLookup {
  const options = page.items.map((d) => ({
    id: d.id,
    name: d.name,
    prefix: d.task_prefix,
    permissions: d.permissions,
  }));
  return {
    options,
    byId: new Map(options.map((o) => [o.id, o])),
    truncated: page.next_cursor !== null,
  };
}

export function useDivisionLookup({ enabled = true }: { enabled?: boolean } = {}) {
  return useListDivisions(params, {
    query: { enabled, staleTime: DIVISION_NAMES_STALE_MS, select: selectLookup },
  });
}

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
            prefix: record.task_prefix,
            permissions: record.permissions,
          }),
        }
      : lookup.data;
  return { data, isPending: lookup.isPending || (missing && single.isPending) };
}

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

export function useDivisionSearch(q: string, enabled: boolean, limit: number) {
  return useListDivisions(
    { limit, ...(q ? { q } : {}) },
    {
      query: {
        enabled,
        staleTime: DIVISION_NAMES_STALE_MS,
        placeholderData: keepPreviousData,
        select: selectOptions,
      },
    },
  );
}

export function defaultDivisionId(
  options: readonly DivisionOption[],
  activeDivisionId: string | null | undefined,
  preferred?: string | undefined,
): string {
  const allowed = (id: string | null | undefined): id is string =>
    Boolean(id) && options.some((d) => d.id === id);
  if (allowed(preferred)) return preferred;
  if (allowed(activeDivisionId)) return activeDivisionId;
  return options.length === 1 ? (options[0]?.id ?? "") : "";
}
