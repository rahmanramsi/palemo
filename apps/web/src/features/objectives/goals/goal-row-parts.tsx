import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { ArchiveIcon, Building2Icon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { TaskAssignee } from "@/api/generated/model/taskAssignee";
import { isKpiLate, KpiCheckinState } from "@/features/objectives/components/kpi-cells";
import {
  AddToMission,
  AddToObjective,
  KindIcon,
  KpiMenu,
  MissionMenu,
  ObjectiveMenu,
} from "@/features/objectives/goals/goal-menus";
import { goalRefText } from "@/features/objectives/goals/goal-ref";
import { goalNodeRefText, isBranch, type GoalNode } from "@/features/objectives/goals/goal-tree";
import { useActualText } from "@/features/objectives/goals/use-actual-text";
import { orderedPics } from "@/shared/display/pic-avatars";
import { LateBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { initialsOf } from "@/shared/lib/initials";
import { cn } from "@/shared/lib/utils";

const FACES_MAX = 3;
const SHORT_NAME_MIN = 3;
const HREF_TARGET = "GOAL_TARGET";

function shortName(name: string): string {
  const [first = ""] = name.trim().split(/\s+/);
  return first.length >= SHORT_NAME_MIN ? first : name;
}

export const goalHref = (template: string, text: string) => template.replace(HREF_TARGET, text);
export const goalHrefSearch = (prev: Record<string, unknown>) => ({ ...prev, show: HREF_TARGET });

export function isLateNode(node: GoalNode): boolean {
  if (node.kind === "objective") return node.objective.risk_status === "late";
  return node.kind === "kpi" && isKpiLate(node.kpi);
}

export const hasScore = (node: GoalNode) =>
  node.kind !== "person" && !(node.kind === "kpi" && node.kpi.monitoring);

export function NodeStates({ node }: { node: GoalNode }) {
  const { t } = useLingui();
  if (node.kind === "mission")
    return node.mission.archived_at === null ? null : (
      <StatusBadge icon={ArchiveIcon}>{t`Archived`}</StatusBadge>
    );
  if (node.kind !== "kpi") return isLateNode(node) ? <LateBadge /> : null;
  return (
    <>
      <KpiCheckinState kpi={node.kpi} />
      {isLateNode(node) ? <LateBadge /> : null}
      {node.kpi.monitoring ? <StatusBadge>{t`Monitoring only`}</StatusBadge> : null}
    </>
  );
}

export function hasStates(node: GoalNode): boolean {
  if (node.kind === "mission") return node.mission.archived_at !== null;
  return (
    isLateNode(node) || (node.kind === "kpi" && (node.kpi.needs_checkin || node.kpi.monitoring))
  );
}

export function useNodeName() {
  const { t } = useLingui();
  return (node: GoalNode) => (node.kind === "person" && !node.person ? t`No PIC` : node.name);
}

function useSpokenKind() {
  const { t } = useLingui();
  return (node: GoalNode) => {
    if (node.kind === "mission") {
      const { number } = node.mission;
      return number === null ? t`Mission` : t`Mission ${number}`;
    }
    if (node.kind === "objective") return t`Objective`;
    if (node.kind === "kpi") return t`KPI`;
    return node.kind === "person" ? t`PIC` : t`Division`;
  };
}

const boldClass: Record<GoalNode["kind"], string> = {
  division: "font-semibold",
  mission: "font-semibold",
  person: "font-semibold",
  objective: "font-medium",
  kpi: "",
};

export function NodeTitle({
  node,
  selected,
  tabbable,
  hrefTemplate,
  className,
}: {
  node: GoalNode;
  selected: boolean;
  tabbable: boolean;
  hrefTemplate: string;
  className?: string;
}) {
  const spoken = useSpokenKind()(node);
  const name = useNodeName()(node);
  const ref = goalNodeRefText(node);
  const shared = {
    "data-goal-title": node.key,
    tabIndex: tabbable ? 0 : -1,
    title: name,
    className: cn(
      "line-clamp-2 outline-none [overflow-wrap:anywhere]",
      boldClass[node.kind],
      className,
    ),
  };
  const body = (
    <>
      <span className="sr-only">{spoken}: </span>
      <bdi>{name}</bdi>
    </>
  );
  return ref ? (
    <a
      href={goalHref(hrefTemplate, ref)}
      draggable={false}
      data-goal-open={ref}
      data-goal-row={ref}
      aria-current={selected || undefined}
      {...shared}
    >
      {body}
    </a>
  ) : (
    <span {...shared}>{body}</span>
  );
}

function Face({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-heading text-[0.625rem] font-bold text-accent-foreground"
    >
      {initialsOf(name)}
    </span>
  );
}

export function NodeIcon({ node, className }: { node: GoalNode; className?: string }) {
  if (node.kind === "person" && node.person) return <Face name={node.person.name} />;
  if (node.kind === "division")
    return (
      <Building2Icon
        aria-hidden="true"
        className={cn("size-4 shrink-0 text-muted-foreground", className)}
      />
    );
  return <KindIcon kind={node.kind} {...(className ? { className } : {})} />;
}

export function BranchToggle({
  node,
  open,
  onToggle,
  className,
}: {
  node: GoalNode;
  open: boolean;
  onToggle: (node: GoalNode, open: boolean) => void;
  className: string;
}) {
  const { t } = useLingui();
  const name = useNodeName()(node);
  if (!isBranch(node)) return <span aria-hidden="true" className={cn("shrink-0", className)} />;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-expanded={open}
      aria-label={open ? t`Collapse ${name}` : t`Expand ${name}`}
      className={cn(
        "relative z-1 grid shrink-0 place-items-center rounded-md text-muted-foreground pointer-fine:hover:bg-muted pointer-fine:hover:text-foreground",
        className,
      )}
      onClick={() => onToggle(node, !open)}
    >
      <ChevronRightIcon
        aria-hidden="true"
        className={cn("size-4 rtl:-scale-x-100", open && "rotate-90 rtl:rotate-90")}
      />
    </button>
  );
}

export function PicLinks({
  people,
  divisionId,
  hrefTemplate,
}: {
  people: readonly TaskAssignee[];
  divisionId: string;
  hrefTemplate: string;
}) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="text-muted-foreground">{t`No PIC`}</span>;
  const ordered = orderedPics(people);
  const shown = ordered.length > FACES_MAX + 1 ? ordered.slice(0, FACES_MAX) : ordered;
  const extra = ordered.length - shown.length;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {shown.map((person) => {
        const ref = goalRefText({ kind: "person", id: person.id, divisionId });
        return (
          <a
            key={person.id}
            href={goalHref(hrefTemplate, ref)}
            draggable={false}
            data-goal-open={ref}
            title={person.name}
            aria-label={person.name}
            className="relative z-1 flex min-w-6 items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-fine:hover:underline"
          >
            <Face name={person.name} />
            {people.length === 1 ? (
              <span className="min-w-0 truncate">{shortName(person.name)}</span>
            ) : null}
          </a>
        );
      })}
      {extra > 0 ? (
        <span
          title={ordered.map((person) => person.name).join(", ")}
          className="text-[0.8125rem] text-muted-foreground tabular-nums"
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

export function PicFaces({ people }: { people: readonly TaskAssignee[] }) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="shrink-0">{t`No PIC`}</span>;
  const ordered = orderedPics(people);
  const names = ordered.map((person) => person.name).join(", ");
  const extra = ordered.length - FACES_MAX;
  return (
    <span role="img" aria-label={t`PIC: ${names}`} className="flex shrink-0 items-center gap-1">
      {ordered.slice(0, FACES_MAX).map((person) => (
        <Face key={person.id} name={person.name} />
      ))}
      {extra > 0 ? `+${extra}` : null}
    </span>
  );
}

export function useFigureText() {
  const { t } = useLingui();
  const format = useFormat();
  const actualText = useActualText();
  return (node: GoalNode): string => {
    if (node.kind === "kpi") return actualText(node.kpi);
    if (node.kind === "division") {
      const count = node.division.kpi_count;
      return count > 0 ? plural(count, { one: "# KPI", other: "# KPIs" }) : "";
    }
    if (node.kind !== "objective") return "";
    const { measured_kpi_count: measured, scored_kpi_count: scored } = node.objective;
    if (measured === 0 || measured >= scored) return "";
    const partText = format.number(measured);
    const wholeText = format.number(scored);
    return t`${partText} of ${wholeText} KPIs measured`;
  };
}

export function NodeActions({
  node,
  year,
  add,
  className = "",
}: {
  node: GoalNode;
  year: number;
  add: boolean;
  className?: string;
}): ReactNode {
  if (node.kind === "mission")
    return (
      <>
        {add ? (
          <AddToMission
            mission={node.mission}
            division={node.division}
            year={year}
            className={className}
          />
        ) : null}
        <MissionMenu
          mission={node.mission}
          division={node.division}
          year={year}
          className={className}
        />
      </>
    );
  if (node.kind === "objective")
    return (
      <>
        {add ? <AddToObjective objective={node.objective} className={className} /> : null}
        <ObjectiveMenu objective={node.objective} className={className} />
      </>
    );
  return node.kind === "kpi" ? (
    <KpiMenu kpi={node.kpi} objectiveId={node.objective.id} className={className} />
  ) : null;
}
