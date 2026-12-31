import { createContext, use } from "react";

import type { StepDelta } from "@/shared/list-reader/model";
import type { RowLink } from "@/shared/list-reader/types";

export interface ReaderContextValue {
  selectedKey: string | null;
  single: boolean;
  phone: boolean;
  listLabel: string;
  position: { index: number; total: number } | null;
  canStep: { previous: boolean; next: boolean };
  step: (delta: StepDelta) => void;
  close: () => void;
}

export const ReaderContext = createContext<ReaderContextValue | null>(null);

export const useReader = () => use(ReaderContext);

export interface RowContextValue {
  rowKey: string;
  link: RowLink | null;
  selected: boolean;
  tabStop: boolean;
  replace: boolean;
  single: boolean;
}

export const RowContext = createContext<RowContextValue | null>(null);

export function useListRow(): RowContextValue {
  const row = use(RowContext);
  if (!row) throw new Error("ListRow must be rendered by ListReader renderRow");
  return row;
}
