import type { ReactNode } from "react";

import { FilterButton } from "@/shared/data-table/filter-button";
import { FilterChips, type FilterChip } from "@/shared/data-table/filter-chips";
import { cn } from "@/shared/lib/utils";

export interface ToolbarFilter {
  title: string;
  fields: ReactNode;
  chips: readonly FilterChip[];
  chipsHidden?: boolean;
}

export function ListToolbar({
  label,
  leading,
  search,
  help,
  filter,
  trailing,
  className,
}: {
  label: string;
  leading?: ReactNode;
  search?: ReactNode;
  help?: ReactNode;
  filter?: ToolbarFilter | undefined;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="search"
      aria-label={label}
      data-list-toolbar=""
      className={cn("grid grid-cols-[minmax(0,1fr)] gap-2", className)}
    >
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        {leading}
        {search ? <div className="min-w-0 flex-1 basis-40 sm:max-w-sm">{search}</div> : null}
        {help || filter || trailing ? (
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {help}
            {filter ? (
              <FilterButton count={filter.chips.length} title={filter.title} align="end">
                {filter.fields}
              </FilterButton>
            ) : null}
            {trailing}
          </div>
        ) : null}
      </div>
      {filter && !filter.chipsHidden ? <FilterChips chips={filter.chips} /> : null}
    </div>
  );
}
