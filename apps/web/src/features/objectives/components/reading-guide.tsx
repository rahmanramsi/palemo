import { useLingui } from "@lingui/react/macro";
import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import {
  CappedAchievementRule,
  KPI_ACHIEVEMENT_CAP,
} from "@/shared/display/capped-achievement-help";
import { helpTriggerClass } from "@/shared/display/help-popover";
import { cn } from "@/shared/lib/utils";

export type ReadingGuideTopic =
  | "achievement"
  | "division-achievement"
  | "late"
  | "late-projects"
  | "kpi-actuals"
  | "division-score"
  | "division-order"
  | "expected"
  | "personal-score";

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <ul className="grid list-disc gap-0.5 ps-4 text-sm text-pretty text-muted-foreground">
        {children}
      </ul>
    </div>
  );
}

export function ReadingGuide({
  topics,
  className,
}: {
  topics: readonly ReadingGuideTopic[];
  className?: string;
}) {
  const { t } = useLingui();
  const cap = KPI_ACHIEVEMENT_CAP;
  const shows = (topic: ReadingGuideTopic) => topics.includes(topic);
  return (
    <Popover>
      <PopoverTrigger aria-label={t`How to read`} className={cn(helpTriggerClass, className)}>
        <CircleHelpIcon aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        className="grid w-80 max-w-[calc(100vw-2rem)] gap-3"
      >
        <PopoverTitle>{t`How to read`}</PopoverTitle>
        {shows("achievement") ? (
          <Topic title={t`Achievement`}>
            <li>{t`Weighted average of measured KPIs`}</li>
            <li>{t`KPIs without a value and monitoring KPIs are left out`}</li>
            <li>
              <CappedAchievementRule />
            </li>
          </Topic>
        ) : null}
        {shows("division-achievement") ? (
          <Topic title={t`KPI achievement`}>
            <li>{t`Mean achievement of measured objectives · Each KPI counts at most ${cap}%`}</li>
          </Topic>
        ) : null}
        {shows("division-score") ? (
          <>
            <Topic title={t`Final score`}>
              <li>{t`KPI achievement + project points`}</li>
              <li>{t`Empty until a KPI is measured`}</li>
            </Topic>
            <Topic title={t`KPI achievement`}>
              <li>{t`Mean achievement of measured objectives · Each KPI counts at most ${cap}%`}</li>
            </Topic>
            <Topic title={t`Project points`}>
              <li>{t`20 × projects on time ÷ projects counted`}</li>
              <li>{t`Counted: due this year, finished or past due, not cancelled`}</li>
              <li>{t`On time: finished by the due date`}</li>
              <li>{t`A due date moved after it passed still counts as late, in the year it passed`}</li>
            </Topic>
          </>
        ) : null}
        {shows("late") ? (
          <Topic title={t`Late`}>
            <li>{t`The year has ended below 100%`}</li>
          </Topic>
        ) : null}
        {shows("late-projects") ? (
          <Topic title={t`Late projects`}>
            <li>{t`Past the finish date with open tasks`}</li>
          </Topic>
        ) : null}
        {shows("kpi-actuals") ? (
          <Topic title={t`KPIs needing actuals`}>
            <li>{t`No actual for the period · Overdue from day 7 after the period ends`}</li>
          </Topic>
        ) : null}
        {shows("expected") ? (
          <Topic title={t`Expected`}>
            <li>{t`Totals: an equal share per finished period`}</li>
            <li>{t`Averages and latest values: the full target`}</li>
          </Topic>
        ) : null}
        {shows("personal-score") ? (
          <Topic title={t`Final score per person`}>
            <li>{t`Mean achievement of the person’s KPIs, each from 0% to 100%`}</li>
            <li>{t`+5 per project on time with a finished task or sub-task of the person, at most 20`}</li>
            <li>{t`KPIs without an actual count as 0% from January 7 and in a set score`}</li>
            <li>{t`Averages and latest values: an ended period not filled counts as 0% once entry closes and in a set score`}</li>
            <li>{t`KPIs and projects of every division count, also after the person was removed from it`}</li>
          </Topic>
        ) : null}
        {shows("division-order") ? (
          <Topic title={t`Sort order`}>
            <li>{t`Highest final score first`}</li>
          </Topic>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
