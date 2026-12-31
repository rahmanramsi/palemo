import { useLingui } from "@lingui/react/macro";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { isoWeekRange, shiftIsoWeek } from "@/features/dashboard/calendar";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function WeekPicker({
  week,
  currentWeek,
  onChange,
}: {
  week: string;
  currentWeek: string;
  onChange: (week: string | undefined) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const nextRef = useRef<HTMLButtonElement>(null);
  const labelHidden = useFilterLabelsHidden();
  const go = (next: string) => onChange(next === currentWeek ? undefined : next);
  const range = isoWeekRange(week);
  const dates = format.dateRange(range.start, range.end);
  return (
    <div role="group" aria-label={t`Week`} className="grid gap-1.5">
      {labelHidden ? null : (
        <span className="text-sm leading-none font-medium" aria-hidden="true">
          {t`Week`}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          className={cn(
            "max-lg:order-last active:scale-[0.97] pointer-coarse:h-11",
            week === currentWeek && "invisible",
          )}
          onClick={() => {
            nextRef.current?.focus();
            onChange(undefined);
          }}
        >
          {t`This week`}
        </Button>
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-1 sm:flex-none sm:basis-auto">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="active:scale-[0.97] pointer-coarse:size-11"
            onClick={() => go(shiftIsoWeek(week, -1))}
          >
            <ChevronLeftIcon aria-hidden="true" />
            <span className="sr-only">{t`Previous week`}</span>
          </Button>
          <p
            aria-live="polite"
            className="font-numeric min-w-0 flex-1 text-center text-sm text-balance tabular-nums sm:w-58 sm:flex-none"
          >
            {dates}
          </p>
          <Button
            ref={nextRef}
            type="button"
            variant="outline"
            size="icon"
            className="active:scale-[0.97] pointer-coarse:size-11"
            onClick={() => go(shiftIsoWeek(week, 1))}
          >
            <ChevronRightIcon aria-hidden="true" />
            <span className="sr-only">{t`Next week`}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
