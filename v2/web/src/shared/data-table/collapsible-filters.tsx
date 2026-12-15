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
  label: string;
  search?: ReactNode;
  activeCount: number;
  className?: string;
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
