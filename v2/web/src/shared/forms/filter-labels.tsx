import { createContext, use, type ReactNode } from "react";

const FilterLabelsHiddenContext = createContext(false);

export function FilterLabels({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return <FilterLabelsHiddenContext value={hidden}>{children}</FilterLabelsHiddenContext>;
}

export function useFilterLabelsHidden() {
  return use(FilterLabelsHiddenContext);
}
