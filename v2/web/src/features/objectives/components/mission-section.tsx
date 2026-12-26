import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { MissionGroup } from "@/features/objectives/mission-list";
import { cardClass } from "@/shared/components/card";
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

function MissionLateLink({ missionId, children }: { missionId: string; children: ReactNode }) {
  return (
    <Link
      to="/division"
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        risk: "late" as const,
        mission: missionId,
        cursor: undefined,
      })}
      resetScroll={false}
      className="inline-flex min-h-6 items-center rounded-sm text-status-late underline-offset-4 hover:underline pointer-coarse:-my-2.5 pointer-coarse:min-h-11"
    >
      {children}
    </Link>
  );
}

function missionHasNumbers(group: MissionGroup, lateOnly: boolean): boolean {
  const { summary, objectives } = group;
  if (!summary || summary.objective_count === 0) return false;
  return (
    lateOnly ||
    objectives.length < summary.objective_count ||
    summary.achievement !== null ||
    summary.objective_risk.late > 0
  );
}

function MissionNumbers({ group, lateOnly }: { group: MissionGroup; lateOnly: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary, objectives } = group;
  if (!summary || !missionHasNumbers(group, lateOnly)) return null;
  const { achievement, objective_count: count } = summary;
  const late = summary.objective_risk.late;
  const expected = lateOnly ? late : count;
  const shown = Math.min(objectives.length, expected);
  const partText = format.number(lateOnly ? expected : shown);
  const wholeText = format.number(count);
  const partial = lateOnly || shown < count;
  const lateText = format.number(late);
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
      {!lateOnly && late > 0 ? (
        <MissionLateLink missionId={mission.id}>{t`${lateText} late`}</MissionLateLink>
      ) : null}
    </span>
  );
}

export function MissionSection({
  group,
  lateOnly,
  onEdit,
  onAddObjective,
  children,
}: {
  group: MissionGroup;
  lateOnly: boolean;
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
  const hasNumbers = missionHasNumbers(group, lateOnly);
  return (
    <section
      aria-labelledby={headingId}
      data-mission-section={mission.id}
      className={cn(cardClass, "min-w-0 pb-1")}
    >
      <div className="flex items-start gap-x-2 ps-4 pe-1.5 pt-1.5 pb-1.5">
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
          {active && !hasNumbers ? null : (
            <div
              className={cn(
                "flex items-center gap-3 self-start",
                active && "ps-6 @xl/missions:ps-0",
                (clamped || expanded) && "pointer-coarse:@max-xl/missions:-mt-2",
              )}
            >
              {active ? null : (
                <StatusBadge tone="neutral" icon={ArchiveIcon}>
                  {t`Archived`}
                </StatusBadge>
              )}
              <MissionNumbers group={group} lateOnly={lateOnly} />
            </div>
          )}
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
          className="mx-1.5 mt-1 text-muted-foreground"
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
