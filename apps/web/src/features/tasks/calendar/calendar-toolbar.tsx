import { useLingui } from "@lingui/react/macro";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CalendarScale } from "@/features/tasks/calendar/calendar-dates";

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
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          data-turn={-1}
          aria-label={weekly ? t`Previous week` : t`Previous month`}
          onClick={() => onTurn(-1)}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" onClick={onToday}>
          {t`Today`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          data-turn={1}
          aria-label={weekly ? t`Next week` : t`Next month`}
          onClick={() => onTurn(1)}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>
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
