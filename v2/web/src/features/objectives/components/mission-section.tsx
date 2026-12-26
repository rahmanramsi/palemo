import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { Button } from "@/components/ui/button";
import type { MissionGroup } from "@/features/objectives/mission-list";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function useIsClamped(text: string, expanded: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || expanded) return;
    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);
  return { ref, clamped };
}

function MissionRiskLink({
  missionId,
  status,
  children,
}: {
  missionId: string;
  status: Extract<RiskStatus, "late" | "at_risk">;
  children: ReactNode;
}) {
  return (
    <Link
      to="/division"
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        risk: status,
        mission: missionId,
        cursor: undefined,
      })}
      resetScroll={false}
      className={cn(
        "inline-flex min-h-6 items-center rounded-sm underline-offset-4 hover:underline pointer-coarse:min-h-11",
        status === "late" ? "text-status-late" : "text-status-at-risk",
      )}
    >
      {children}
    </Link>
  );
}

function MissionNumbers({
  group,
  riskFilter,
}: {
  group: MissionGroup;
  riskFilter: RiskStatus | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary, objectives } = group;
  if (!summary || summary.objective_count === 0) return null;
  const { achievement, objective_risk: risk, objective_count: count } = summary;
  const expected = riskFilter ? risk[riskFilter] : count;
  const shown = Math.min(objectives.length, expected);
  const partText = format.number(riskFilter ? expected : shown);
  const wholeText = format.number(count);
  const partial = riskFilter !== undefined || shown < count;
  const lateText = format.number(risk.late);
  const atRiskText = format.number(risk.at_risk);
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-x-3 text-sm">
      {partial ? (
        <span className="text-muted-foreground">
          {t`Objectives`}{" "}
          <span className="font-numeric tabular-nums">{t`${partText} of ${wholeText}`}</span>
        </span>
      ) : null}
      {achievement !== null ? (
        <span className="font-numeric text-muted-foreground tabular-nums">
          <span className="sr-only">{t`Achievement`} </span>
          {format.percent(achievement)}
        </span>
      ) : null}
      {riskFilter === undefined && risk.late > 0 ? (
        <MissionRiskLink missionId={mission.id} status="late">
          {t`${lateText} late`}
        </MissionRiskLink>
      ) : null}
      {riskFilter === undefined && risk.at_risk > 0 ? (
        <MissionRiskLink missionId={mission.id} status="at_risk">
          {t`${atRiskText} at risk`}
        </MissionRiskLink>
      ) : null}
    </span>
  );
}

export function MissionSection({
  group,
  riskFilter,
  onEdit,
  onAddObjective,
  children,
}: {
  group: MissionGroup;
  riskFilter: RiskStatus | undefined;
  onEdit: (() => void) | undefined;
  onAddObjective: (() => void) | undefined;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { mission } = group;
  const { number, text } = mission;
  const [expanded, setExpanded] = useState(false);
  const { ref, clamped } = useIsClamped(text, expanded);
  const headingId = `mission-${mission.id}-heading`;
  const active = number !== null;
  const missionNumber = number ?? "";
  return (
    <section aria-labelledby={headingId} data-mission-section={mission.id}>
      <div className="flex items-start gap-x-2 pb-1.5">
        <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 pt-1.5 @xl/missions:grid-cols-[minmax(0,1fr)_auto]">
          <div className="grid min-w-0 justify-items-start">
            <h3 id={headingId} className="flex min-w-0 font-heading text-base/6 font-semibold">
              {active ? (
                <span className="w-6 shrink-0 font-numeric font-normal text-muted-foreground tabular-nums">
                  <span className="sr-only">{t`Mission`} </span>
                  {number}
                </span>
              ) : null}
              <span
                ref={ref}
                className={cn("[overflow-wrap:anywhere]", !expanded && "line-clamp-2")}
              >
                {text}
              </span>
            </h3>
            {clamped || expanded ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-describedby={headingId}
                className="ms-3.5 text-muted-foreground aria-expanded:bg-transparent pointer-coarse:h-11"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? t`Show less` : t`Show more`}
              </Button>
            ) : null}
          </div>
          <div
            className={cn(
              "flex items-center gap-3 self-start pointer-coarse:@xl/missions:-my-2.5",
              active && "ps-6 @xl/missions:ps-0",
              !clamped && !expanded && "pointer-coarse:@max-xl/missions:-my-2.5",
            )}
          >
            {active ? null : (
              <StatusBadge tone="neutral" icon={ArchiveIcon}>
                {t`Archived`}
              </StatusBadge>
            )}
            <MissionNumbers group={group} riskFilter={riskFilter} />
          </div>
        </div>
        {onEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={t`Edit mission ${missionNumber}`}
            onClick={onEdit}
          >
            <PencilIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {children}
      {onAddObjective ? (
        <Button
          type="button"
          variant="ghost"
          className="mt-1 text-muted-foreground"
          aria-label={t`Add objective to mission ${missionNumber}`}
          onClick={onAddObjective}
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {t`Add objective`}
        </Button>
      ) : null}
    </section>
  );
}
