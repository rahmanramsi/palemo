import { Trans } from "@lingui/react/macro";
import { InboxIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

type EmptyStateProps = {
  description?: ReactNode;
  action?: ReactNode;
  onClearFilters?: () => void;
  icon?: ReactNode;
  compact?: boolean;
  className?: string | undefined;
} & (
  | {
      kind?: "no-data";
      title: ReactNode;
    }
  | { kind: "no-results"; title?: ReactNode }
);

export function EmptyState({
  kind = "no-data",
  title,
  description,
  action,
  onClearFilters,
  icon,
  compact = false,
  className,
}: EmptyStateProps) {
  const noResults = kind === "no-results";
  if (compact && !noResults)
    return (
      <div
        className={cn(
          "flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground",
          className,
        )}
      >
        <p>{title}</p>
        {action}
      </div>
    );
  return (
    <div
      className={cn(
        "grid justify-items-center gap-2 rounded-xl border border-dashed border-input px-4 py-10 text-center",
        className,
      )}
    >
      <span className="mb-1 grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground">
        {icon ??
          (noResults ? (
            <SearchXIcon aria-hidden="true" className="size-5" />
          ) : (
            <InboxIcon aria-hidden="true" className="size-5" />
          ))}
      </span>
      <p className="font-heading text-base font-semibold">
        {title ?? <Trans>No results for these filters</Trans>}
      </p>
      {description ? (
        <p className="max-w-[55ch] text-sm text-muted-foreground">{description}</p>
      ) : null}
      {noResults && onClearFilters ? (
        <Button type="button" variant="outline" className="mt-2" onClick={onClearFilters}>
          <Trans>Clear filters</Trans>
        </Button>
      ) : null}
      {!noResults && action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
