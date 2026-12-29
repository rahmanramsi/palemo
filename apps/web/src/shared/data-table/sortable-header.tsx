import { useLingui } from "@lingui/react/macro";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { SortState } from "@/shared/data-table/types";

export function SortableHeader({
  columnId,
  sort,
  children,
}: {
  columnId: string;
  sort: SortState;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const active = sort.by === columnId;
  const nextDir = active && sort.dir === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDownIcon : sort.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <button
      type="button"
      onClick={() => sort.onChange(columnId, nextDir)}
      className="-mx-1.5 inline-flex min-h-6 items-center gap-1 rounded-lg px-1.5 py-0.5 font-medium hover:bg-muted pointer-coarse:min-h-11"
    >
      {children}
      <Icon aria-hidden="true" className={active ? "size-3.5" : "size-3.5 text-muted-foreground"} />
      <span className="sr-only">
        {nextDir === "asc" ? t`, sort ascending` : t`, sort descending`}
      </span>
    </button>
  );
}
