import { Trans } from "@lingui/react/macro";
import { InboxIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

/**
 * Empty content area (UX §9.5, NN/g empty states). Two kinds:
 * - `kind="no-data"`: nothing exists yet; explain what the list is for and offer a CTA (`action`).
 * - `kind="no-results"`: filters matched nothing; offers "Clear filters" (`onClearFilters`).
 * Never render it while the list is still loading.
 */
type EmptyStateProps = {
  description?: ReactNode;
  /** CTA for `no-data`, e.g. a Link styled as a button: `outline` when the same action is already the view's primary (header button), so one primary per view (W-31). */
  action?: ReactNode;
  onClearFilters?: () => void;
  icon?: ReactNode;
  className?: string | undefined;
} & (
  | {
      kind?: "no-data";
      /** Required: names the object, "No tasks yet" (W-24). There is no generic fallback. */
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
  className,
}: EmptyStateProps) {
  const noResults = kind === "no-results";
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
