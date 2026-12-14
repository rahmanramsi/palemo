// List filter bar (UX §9.3, IA-30): from `md` the search box and every filter sit in one grid
// (`className` sets its columns with `md:`/`lg:` variants). Below `md` only the search box and a
// "Filters (n)" toggle show, so the list starts on the first screen; the toggle expands the other
// filters in place. CSS only (no JS breakpoint, no overlay chunk); values stay in the URL.
import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

export function CollapsibleFilters({
  label,
  search,
  activeCount,
  className,
  children,
}: {
  /** Accessible name of the search landmark, e.g. "Filter projects". */
  label: string;
  /** The `ListSearchBox` (always visible). None: the phone row is only the "Filters" toggle. */
  search?: ReactNode;
  /** Filters set besides the search text (shown on the phone toggle). */
  activeCount: number;
  /** Grid columns from `md` (e.g. `md:grid-cols-2 lg:grid-cols-4`). */
  className?: string;
  /** The other filters (SelectField …). */
  children: ReactNode;
}) {
  const { t } = useLingui();
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <div role="search" aria-label={label} className={cn("grid items-start gap-3", className)}>
      <div className="flex items-end gap-2 md:contents">
        {search ? <div className="grid min-w-0 flex-1 md:contents">{search}</div> : null}
        <Button
          type="button"
          variant="outline"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
          className="shrink-0 pointer-coarse:h-11 md:hidden"
        >
          <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
          {activeCount > 0 ? t`Filters (${activeCount})` : t`Filters`}
        </Button>
      </div>
      <div
        id={panelId}
        className={cn(expanded ? "grid items-start gap-3 sm:grid-cols-2" : "hidden", "md:contents")}
      >
        {children}
      </div>
    </div>
  );
}
