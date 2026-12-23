import {
  useGetDivision,
  useListDivisions,
} from "@/api/generated/endpoints/organization/organization";
import { LOOKUP_LIMIT } from "@/shared/lookups/divisions";

const DIVISION_STALE_MS = 5 * 60_000;

export function useDivisionPrefix(divisionId: string | null): string | undefined {
  const listed = useListDivisions(
    { limit: LOOKUP_LIMIT },
    {
      query: {
        enabled: divisionId !== null,
        staleTime: DIVISION_STALE_MS,
        select: (page) => page.items.find((d) => d.id === divisionId)?.task_prefix ?? null,
      },
    },
  );
  const single = useGetDivision(divisionId ?? "", {
    query: {
      enabled: divisionId !== null && listed.isSuccess && listed.data === null,
      staleTime: DIVISION_STALE_MS,
      select: (d) => d.task_prefix,
    },
  });
  return listed.data ?? single.data;
}
