import type { ListQueryState } from "@/shared/data-table/types";

type QueryLike<D> = {
  data: D | undefined;
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

function clientPage<T>(
  items: T[],
  page: { cursor: string | undefined; limit: number } | undefined,
) {
  if (!page) return { items, next_cursor: null, prev_cursor: null };
  const parsed = Number(page.cursor ?? "0");
  const offset = Number.isInteger(parsed) && parsed > 0 && parsed < items.length ? parsed : 0;
  const end = offset + page.limit;
  return {
    items: items.slice(offset, end),
    next_cursor: end < items.length ? String(end) : null,
    prev_cursor: offset > 0 ? String(Math.max(0, offset - page.limit)) : null,
  };
}

export function asListQuery<D, T>(
  query: QueryLike<D>,
  pick: (data: D) => T[],
  page?: { cursor: string | undefined; limit: number },
): ListQueryState<T> {
  return {
    data: query.data ? clientPage(pick(query.data), page) : undefined,
    error: query.error,
    isPending: query.isPending,
    isPlaceholderData: query.isPlaceholderData,
    refetch: query.refetch,
  };
}
