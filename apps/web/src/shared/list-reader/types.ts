import type { LinkOptions } from "@tanstack/react-router";
import type { ReactNode } from "react";

export interface ListReaderPaging {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError?: boolean;
  fetchNextPage: () => unknown;
}

export interface ListReaderGroup<T> {
  id: string;
  items: readonly T[];
  label?: ReactNode;
  count?: ReactNode;
  tone?: "late" | undefined;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  paging?: ListReaderPaging | undefined;
}

export interface ListReaderQuery {
  isPending: boolean;
  error: unknown;
  refetch: () => unknown;
  isPlaceholderData?: boolean;
}

export type RowLink = LinkOptions;

export type FocusTarget = "row" | "reader" | "previous" | "next";
