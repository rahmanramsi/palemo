import { useLingui } from "@lingui/react/macro";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { isoWeekRange, shiftIsoWeek, weekNumber } from "@/features/dashboard/calendar";
import { useFormat } from "@/shared/lib/format";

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
  const go = (next: string) => onChange(next === currentWeek ? undefined : next);
  const range = isoWeekRange(week);
  const number = weekNumber(week);
  const dates = format.dateRange(range.start, range.end);
  return (
    <div role="group" aria-label={t`Week`} className="grid gap-1.5">
      <span className="text-sm leading-none font-medium" aria-hidden="true">
        {t`Week`}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="pointer-coarse:size-11"
          onClick={() => go(shiftIsoWeek(week, -1))}
        >
          <ChevronLeftIcon aria-hidden="true" />
          <span className="sr-only">{t`Previous week`}</span>
        </Button>
        <p
          aria-live="polite"
          className="font-numeric order-first basis-full text-sm tabular-nums sm:order-none sm:min-w-[15rem] sm:basis-auto"
        >
          {dates} <span className="text-muted-foreground">{t`Week ${number}`}</span>
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="pointer-coarse:size-11"
          onClick={() => go(shiftIsoWeek(week, 1))}
        >
          <ChevronRightIcon aria-hidden="true" />
          <span className="sr-only">{t`Next week`}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={week === currentWeek}
          className="pointer-coarse:h-11"
          onClick={() => onChange(undefined)}
        >
          {t`This week`}
        </Button>
      </div>
    </div>
  );
}
