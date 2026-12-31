import type { ReactNode } from "react";

export type ListPage<T> = {
  items: T[];
  next_cursor: string | null;
  prev_cursor: string | null;
};

export type ListQueryState<T> = {
  data: ListPage<T> | undefined;
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

export type SortDirection = "asc" | "desc";

export type SortState = {
  by: string | undefined;
  dir: SortDirection;
  onChange: (by: string, dir: SortDirection) => void;
};

export type DataTableColumn<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  rowHeader?: boolean;
  align?: "start" | "end";
  sortable?: boolean;
  headerHidden?: boolean;
  className?: string;
  width?: string;
  grow?: number;
  minWidth?: string;
  skeletonWidth?: string;
};
