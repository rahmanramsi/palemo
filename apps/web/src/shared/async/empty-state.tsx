import { Trans } from "@lingui/react/macro";
import { useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { cn } from "@/shared/lib/utils";

function ClearFiltersButton({ onClear }: { onClear: () => void }) {
  const cleared = useRef(false);
  const focusHeadingAfterRemoval = (button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (!cleared.current || document.activeElement !== button) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          document.getElementById(PAGE_HEADING_ID)?.focus({ preventScroll: true });
      });
    };
  };
  return (
    <Button
      ref={focusHeadingAfterRemoval}
      type="button"
      variant="outline"
      onClick={() => {
        cleared.current = true;
        onClear();
      }}
    >
      <Trans>Clear filters</Trans>
    </Button>
  );
}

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
    <Empty className={cn("min-h-56 rounded-lg border border-solid bg-card", className)}>
      <EmptyHeader>
        {icon ? <EmptyMedia className="text-muted-foreground">{icon}</EmptyMedia> : null}
        <EmptyTitle className="font-normal tracking-normal [overflow-wrap:anywhere] text-muted-foreground">
          {title ?? <Trans>No results for these filters</Trans>}
        </EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {noResults && onClearFilters ? (
        <EmptyContent>
          <ClearFiltersButton onClear={onClearFilters} />
        </EmptyContent>
      ) : null}
      {!noResults && action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
