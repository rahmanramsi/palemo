import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CalendarScale } from "@/features/tasks/calendar/calendar-dates";
import { PeriodButtons } from "@/features/tasks/calendar/period-buttons";

export function CalendarToolbar({
  scale,
  heading,
  announced,
  status,
  onTurn,
  onToday,
  onScale,
}: {
  scale: CalendarScale;
  heading: string;
  announced: string;
  status: ReactNode;
  onTurn: (by: 1 | -1) => void;
  onToday: () => void;
  onScale: (scale: CalendarScale) => void;
}) {
  const { t } = useLingui();
  const weekly = scale === "week";
  return (
    <div className="cal-top">
      <PeriodButtons
        previous={weekly ? t`Previous week` : t`Previous month`}
        next={weekly ? t`Next week` : t`Next month`}
        onTurn={onTurn}
        onToday={onToday}
      />
      <div className="cal-heading">
        <h2 className="cal-month">{heading}</h2>
        <span className="sr-only" aria-live="polite">
          {announced}
        </span>
        <div className="cal-status">{status}</div>
      </div>
      <Tabs
        value={scale}
        onValueChange={(next) => onScale(next === "week" ? "week" : "month")}
        className="cal-scale"
      >
        <TabsList variant="line" aria-label={t`Calendar range`} data-calendar-scale="">
          <TabsTrigger value="week" className="px-2.5">
            {t`Week`}
          </TabsTrigger>
          <TabsTrigger value="month" className="px-2.5">
            {t`Month`}
          </TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );
}
