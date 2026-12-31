import { Trans, useLingui } from "@lingui/react/macro";
import { ChevronLeftIcon, ChevronRightIcon, Loader2Icon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectControl } from "@/shared/forms/select-field";
import { pageSizes, type PageSize } from "@/shared/lib/search";
import { cn } from "@/shared/lib/utils";

export function CursorPagination({
  nextCursor,
  prevCursor,
  busy = false,
  label,
}: {
  nextCursor: string | null | undefined;
  prevCursor: string | null | undefined;
  busy?: boolean;
  label?: string;
}) {
  const { t } = useLingui();
  const { limit, setLimit, goToCursor } = useListSearch();
  const selectId = useId();
  const [spinnerDirection, setSpinnerDirection] = useState<"prev" | "next" | null>(null);

  if (!nextCursor && !prevCursor) return null;
  const ariaDisabledKeepsFocusWhileBusy = busy || undefined;

  return (
    <nav
      aria-label={label ?? t`Pagination`}
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 text-sm">
        <label htmlFor={selectId} className="text-muted-foreground">
          <Trans>Rows per page</Trans>
        </label>
        <SelectControl
          id={selectId}
          numeric
          className="w-20"
          value={String(limit)}
          disabled={busy}
          onValueChange={(v) => setLimit(Number(v) as PageSize)}
          options={(pageSizes.includes(limit as (typeof pageSizes)[number])
            ? pageSizes
            : [...pageSizes, limit].toSorted((a, b) => a - b)
          ).map((size) => ({ value: String(size), label: String(size) }))}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!prevCursor}
          aria-disabled={ariaDisabledKeepsFocusWhileBusy}
          onClick={() => {
            if (busy) return;
            setSpinnerDirection("prev");
            goToCursor(prevCursor ?? null);
          }}
        >
          <BusyIcon busy={busy && spinnerDirection === "prev"} position="inline-start">
            <ChevronLeftIcon />
          </BusyIcon>
          <Trans>Previous</Trans>
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!nextCursor}
          aria-disabled={ariaDisabledKeepsFocusWhileBusy}
          onClick={() => {
            if (busy) return;
            setSpinnerDirection("next");
            goToCursor(nextCursor ?? null);
          }}
        >
          <Trans>Next</Trans>
          <BusyIcon busy={busy && spinnerDirection === "next"} position="inline-end">
            <ChevronRightIcon />
          </BusyIcon>
        </Button>
      </div>
    </nav>
  );
}

function BusyIcon({
  busy,
  position,
  children,
}: {
  busy: boolean;
  position: "inline-start" | "inline-end";
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      data-icon={position}
      className="grid size-4 *:col-start-1 *:row-start-1"
    >
      <span
        className={cn(
          "grid place-items-center transition-opacity duration-150",
          busy && "opacity-0 delay-300",
        )}
      >
        {children}
      </span>
      <Loader2Icon
        className={cn(
          "text-muted-foreground transition-opacity duration-150",
          busy ? "animate-spin delay-300 motion-reduce:animate-none" : "opacity-0",
        )}
      />
    </span>
  );
}
