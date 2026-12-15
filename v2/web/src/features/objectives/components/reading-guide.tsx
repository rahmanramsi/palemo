import { useLingui } from "@lingui/react/macro";
import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import {
  CappedAchievementRule,
  KPI_ACHIEVEMENT_CAP,
} from "@/shared/display/capped-achievement-help";
import { RiskRules } from "@/shared/display/risk-help";
import { TimeElapsedRule } from "@/shared/display/time-elapsed-help";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type ReadingGuideTopic =
  | "achievement"
  | "division-achievement"
  | "risk"
  | "project-risk"
  | "time-elapsed"
  | "kpi-actuals"
  | "division-order";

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
  year,
  elapsedPercent,
  className,
}: {
  topics: readonly ReadingGuideTopic[];
  year?: number | undefined;
  elapsedPercent?: number | null | undefined;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const cap = KPI_ACHIEVEMENT_CAP;
  const shows = (topic: ReadingGuideTopic) => topics.includes(topic);
  const elapsed =
    elapsedPercent === undefined
      ? undefined
      : elapsedPercent === null
        ? t`Not started`
        : format.percent(elapsedPercent);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn("text-muted-foreground pointer-coarse:h-11", className)}
          />
        }
      >
        <CircleHelpIcon aria-hidden="true" data-icon="inline-start" />
        {t`How to read`}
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
          <>
            <Topic title={t`Objective achievement`}>
              <li>{t`Mean of measured objectives’ achievement. Each KPI counts at most ${cap}%.`}</li>
            </Topic>
            <Topic title={t`KPI achievement`}>
              <li>{t`Mean of KPIs with an actual. Each KPI counts at most ${cap}%.`}</li>
            </Topic>
          </>
        ) : null}
        {shows("risk") ? (
          <Topic title={t`Risk`}>
            <RiskRules />
          </Topic>
        ) : null}
        {shows("project-risk") ? (
          <Topic title={t`Project risk`}>
            <RiskRules kind="project" />
          </Topic>
        ) : null}
        {shows("time-elapsed") && year !== undefined ? (
          <Topic title={elapsed === undefined ? t`Time elapsed` : t`Time elapsed: ${elapsed}`}>
            <TimeElapsedRule year={year} />
          </Topic>
        ) : null}
        {shows("kpi-actuals") ? (
          <Topic title={t`KPIs needing actuals`}>
            <li>{t`No actual for the period yet. Overdue from day 7 after the period ends.`}</li>
          </Topic>
        ) : null}
        {shows("division-order") ? (
          <Topic title={t`Sort order`}>
            <li>{t`Late first, then at risk, then by name`}</li>
          </Topic>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
