import type { ReactNode } from "react";

/** One page of a cursor-paginated API list (`{items, next_cursor, prev_cursor}`, PLAN §3). */
export type ListPage<T> = {
  items: T[];
  next_cursor: string | null;
  prev_cursor: string | null;
};

/** The parts of a TanStack Query result the list components read. */
export type ListQueryState<T> = {
  data: ListPage<T> | undefined;
  error: unknown;
  isPending: boolean;
  /** True while `placeholderData: keepPreviousData` shows the previous page. */
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

export type SortDirection = "asc" | "desc";

export type SortState = {
  /** Active sort key (a column `id`), or undefined for the API default order. */
  by: string | undefined;
  dir: SortDirection;
  /** Usually `setFilters({ sort, dir })` from useListSearch (clears the cursor). */
  onChange: (by: string, dir: SortDirection) => void;
};

export type DataTableColumn<T> = {
  /** Stable id; also the sort key sent to the API when `sortable`. */
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Identity column (the record name/link): rendered as `<th scope="row">`. Use on one column. */
  rowHeader?: boolean;
  /** `end` for numbers (right-aligned, tabular Manrope). */
  align?: "start" | "end";
  sortable?: boolean;
  /** Visually hidden header text (e.g. the trailing actions column). */
  headerHidden?: boolean;
  className?: string;
  /**
   * Column width (CSS length, e.g. "14rem" or "30%"). When any column sets one, the table uses a
   * fixed layout with a `<colgroup>`, so skeleton rows and data rows have the same column widths
   * (no layout shift when data arrives). Columns without a width share the rest.
   */
  width?: string;
  /**
   * Fixed layout, for a column without `width` (it takes the space left): the narrowest it may
   * get. Default 15rem for the `rowHeader` column, 6rem for others. The table never squeezes it
   * below this; it scrolls inside its region instead (F-r3-028: names cut to 10 characters).
   * Auto layout: the `rowHeader` cell's min width (default 10rem), so its name wraps between words
   * instead of mid-word ("Operatio / ns", F-r6-033).
   */
  minWidth?: string;
  /** Skeleton bar width for this column while loading (CSS width). Default "70%". */
  skeletonWidth?: string;
};
