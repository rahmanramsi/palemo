import { useLingui } from "@lingui/react/macro";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TimelineScale } from "@/features/projects/timeline/timeline-days";
import type { TimelineGroupBy } from "@/features/projects/timeline/timeline-rows";
import { PeriodButtons } from "@/features/tasks/calendar/period-buttons";

export function TimelineToolbar({
  scale,
  groupBy,
  announced,
  undated,
  panel,
  onTurn,
  onToday,
  onScale,
  onGroupBy,
  onPanel,
}: {
  scale: TimelineScale;
  groupBy: TimelineGroupBy;
  announced: string;
  undated: number;
  panel: boolean;
  onTurn: (by: 1 | -1) => void;
  onToday: () => void;
  onScale: (scale: TimelineScale) => void;
  onGroupBy: (groupBy: TimelineGroupBy) => void;
  onPanel: () => void;
}) {
  const { t } = useLingui();
  const previous = {
    week: t`Previous week`,
    month: t`Previous month`,
    quarter: t`Previous quarter`,
  };
  const next = { week: t`Next week`, month: t`Next month`, quarter: t`Next quarter` };
  return (
    <div className="tl-tools">
      <PeriodButtons
        previous={previous[scale]}
        next={next[scale]}
        onTurn={onTurn}
        onToday={onToday}
      />
      <span className="sr-only" aria-live="polite">
        {announced}
      </span>
      <Tabs
        value={groupBy}
        onValueChange={(value) => onGroupBy(value === "assignee" ? "assignee" : "status")}
      >
        <TabsList variant="line" className="pointer-coarse:p-0" aria-label={t`Group by`}>
          <TabsTrigger value="status" className="px-2.5 pointer-coarse:h-11">
            {t`Status`}
          </TabsTrigger>
          <TabsTrigger value="assignee" className="px-2.5 pointer-coarse:h-11">
            {t`PIC`}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <Tabs
        className="ms-auto"
        value={scale}
        onValueChange={(value) => onScale(value as TimelineScale)}
      >
        <TabsList variant="line" className="pointer-coarse:p-0" aria-label={t`Timeline range`}>
          <TabsTrigger value="week" className="px-2.5 pointer-coarse:h-11">
            {t`Week`}
          </TabsTrigger>
          <TabsTrigger value="month" className="px-2.5 pointer-coarse:h-11">
            {t`Month`}
          </TabsTrigger>
          <TabsTrigger value="quarter" className="px-2.5 pointer-coarse:h-11">
            {t`Quarter`}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <Button
        type="button"
        variant="outline"
        aria-expanded={panel}
        disabled={undated === 0 && !panel}
        data-undated-toggle=""
        onClick={onPanel}
      >
        {t`No due date`}
        <span className="text-muted-foreground tabular-nums">{undated}</span>
      </Button>
    </div>
  );
}
