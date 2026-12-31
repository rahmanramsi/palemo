import { useLingui } from "@lingui/react/macro";
import { Link, useRouter, type LinkOptions } from "@tanstack/react-router";
import {
  ClipboardCheckIcon,
  FlagIcon,
  GaugeIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  ScaleIcon,
  TargetIcon,
  TelescopeIcon,
  Trash2Icon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";
import { Fragment, type MouseEvent, type ReactNode } from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Mission } from "@/api/generated/model/mission";
import type { Objective } from "@/api/generated/model/objective";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useObjectiveAccess } from "@/features/objectives/access";
import { canAddKpi } from "@/features/objectives/can-add-kpi";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { useGoalPanel } from "@/features/objectives/goals/goal-panel-context";
import { useGoalReturnState } from "@/features/objectives/goals/goal-return";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

export type GoalKind = "vision" | "mission" | "objective" | "kpi" | "person";

const kindIcons: Record<GoalKind, LucideIcon> = {
  vision: TelescopeIcon,
  mission: FlagIcon,
  objective: TargetIcon,
  kpi: GaugeIcon,
  person: UserIcon,
};

export function KindIcon({ kind, className }: { kind: GoalKind; className?: string }) {
  const Icon = kindIcons[kind];
  return (
    <Icon aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground", className)} />
  );
}

type MenuItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  link?: LinkOptions;
  onSelect?: () => void;
  destructive?: boolean;
  disabledReason?: string | undefined;
};

function MenuItems({ items }: { items: readonly MenuItem[] }) {
  return items.map(({ id, icon: Icon, link, ...item }, index) => {
    const disabled = item.disabledReason !== undefined;
    return (
      <Fragment key={id}>
        {item.destructive && index > 0 ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem
          variant={item.destructive && !disabled ? "destructive" : "default"}
          disabled={disabled}
          {...(link ? { render: <Link {...link} /> } : {})}
          {...(item.onSelect ? { onClick: item.onSelect } : {})}
        >
          <Icon aria-hidden="true" />
          <span className="grid min-w-0">
            <span className="[overflow-wrap:anywhere]">{item.label}</span>
            {disabled ? <span className="text-xs">{item.disabledReason}</span> : null}
          </span>
        </DropdownMenuItem>
      </Fragment>
    );
  });
}

function GoalMenu({
  label,
  className,
  children,
}: {
  label: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            className={cn("text-muted-foreground", className)}
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MissionMenu({
  mission,
  division,
  year,
  className,
}: {
  mission: Mission;
  division: GoalTreeDivision;
  year: number;
  className?: string;
}) {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  if (mission.archived_at !== null) return null;
  const number = mission.number ?? "";
  const items: MenuItem[] = [];
  if (access.canCreate(division, year) === true)
    items.push({
      id: "add",
      label: t`Add objective`,
      icon: PlusIcon,
      onSelect: () => actions.addObjective({ divisionId: division.id, missionId: mission.id }),
    });
  if (access.canEditStatement(division))
    items.push({
      id: "edit",
      label: t`Edit mission`,
      icon: PencilIcon,
      onSelect: () => actions.editMission(mission.id),
    });
  if (items.length === 0) return null;
  return (
    <GoalMenu label={t`Actions for mission ${number}`} className={className}>
      <MenuItems items={items} />
    </GoalMenu>
  );
}

export function useKpiFormLink(objectiveId: string): LinkOptions {
  const state = useGoalReturnState();
  return { to: "/objectives/$objectiveId/kpis/new", params: { objectiveId }, state };
}

type MenuObjective = Pick<Objective, "id" | "name" | "version" | "kpis" | "permissions">;

type ObjectiveItem = "weights" | "add-kpi" | "edit";

export function ObjectiveMenu({
  objective,
  deleteVersion = objective.version,
  without = [],
  className,
}: {
  objective: MenuObjective;
  deleteVersion?: number;
  without?: readonly ObjectiveItem[];
  className?: string;
}) {
  const { t } = useLingui();
  const { name } = objective;
  return (
    <GoalMenu label={t`Actions for ${name}`} className={className}>
      <ObjectiveItems objective={objective} deleteVersion={deleteVersion} without={without} />
    </GoalMenu>
  );
}

function ObjectiveItems({
  objective,
  deleteVersion,
  without,
}: {
  objective: MenuObjective;
  deleteVersion: number;
  without: readonly ObjectiveItem[];
}) {
  const { t } = useLingui();
  const actions = useGoalActions();
  const panel = useGoalPanel();
  const addKpi = useKpiFormLink(objective.id);
  const { id, name, kpis, permissions } = objective;
  const count = kpis.length;
  const fillable = kpis.filter((kpi) => kpi.permissions?.can_checkin === true);
  const canEdit = permissions?.can_edit === true;
  const items: MenuItem[] = fillable.map((kpi) => {
    const kpiName = kpi.name;
    return {
      id: `actual-${kpi.id}`,
      label: fillable.length > 1 ? t`Record actual for ${kpiName}` : t`Record actual`,
      icon: ClipboardCheckIcon,
      onSelect: () => actions.recordActual(kpi.id),
    };
  });
  if (canAddKpi(objective) && !without.includes("add-kpi"))
    items.push({ id: "add-kpi", label: t`Add KPI`, icon: PlusIcon, link: addKpi });
  if (!without.includes("weights") && canEdit && kpis.filter((kpi) => !kpi.monitoring).length > 1)
    items.push({
      id: "weights",
      label: t`Set weights`,
      icon: ScaleIcon,
      onSelect: () => {
        actions.editWeights(id);
        panel?.open({ kind: "objective", id });
      },
    });
  if (canEdit && !without.includes("edit"))
    items.push({
      id: "edit",
      label: t`Edit objective`,
      icon: PencilIcon,
      onSelect: () => actions.editObjective(id),
    });
  items.push({
    id: "activity",
    label: t`Open activity`,
    icon: HistoryIcon,
    onSelect: () =>
      actions.openActivity({ type: "objective", id, version: objective.version, name }),
  });
  if (permissions?.can_delete === true)
    items.push({
      id: "delete",
      label: t`Delete objective`,
      icon: Trash2Icon,
      destructive: true,
      disabledReason: count > 0 ? t`Still has KPIs` : undefined,
      onSelect: () => actions.deleteObjective({ ...objective, version: deleteVersion }),
    });
  return <MenuItems items={items} />;
}

type MenuKpi = Pick<KpiSummary, "id" | "name" | "permissions"> & { has_tasks?: boolean };

export function KpiMenu({
  kpi,
  objectiveId,
  className,
}: {
  kpi: MenuKpi;
  objectiveId: string;
  className?: string;
}) {
  const { t } = useLingui();
  const { name } = kpi;
  return (
    <GoalMenu label={t`Actions for ${name}`} className={className}>
      <KpiItems kpi={kpi} objectiveId={objectiveId} />
    </GoalMenu>
  );
}

function KpiItems({ kpi, objectiveId }: { kpi: MenuKpi; objectiveId: string }) {
  const { t } = useLingui();
  const actions = useGoalActions();
  const state = useGoalReturnState();
  const { id, name, permissions } = kpi;
  const items: MenuItem[] = [];
  if (permissions?.can_checkin === true)
    items.push({
      id: "actual",
      label: t`Record actual`,
      icon: ClipboardCheckIcon,
      onSelect: () => actions.recordActual(id),
    });
  if (permissions?.can_edit === true)
    items.push({
      id: "edit",
      label: t`Edit KPI`,
      icon: PencilIcon,
      link: {
        to: "/objectives/$objectiveId/kpis/$kpiId/edit",
        params: { objectiveId, kpiId: id },
        state,
      },
    });
  items.push({
    id: "activity",
    label: t`Open activity`,
    icon: HistoryIcon,
    onSelect: () => actions.openActivity({ type: "kpi", id, version: 0, name }),
  });
  if (permissions?.can_delete === true)
    items.push({
      id: "delete",
      label: t`Delete KPI`,
      icon: Trash2Icon,
      destructive: true,
      disabledReason: kpi.has_tasks === true ? t`Still has tasks` : undefined,
      onSelect: () => actions.deleteKpi({ id, name, objectiveId }),
    });
  return <MenuItems items={items} />;
}

export function AddToMission({
  mission,
  division,
  year,
  className,
}: {
  mission: Mission;
  division: GoalTreeDivision;
  year: number;
  className?: string;
}) {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  if (mission.archived_at !== null || access.canCreate(division, year) !== true) return null;
  const number = mission.number ?? "";
  const label = t`Add objective to mission ${number}`;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className={cn("text-muted-foreground", className)}
      onClick={() => actions.addObjective({ divisionId: division.id, missionId: mission.id })}
    >
      <PlusIcon aria-hidden="true" />
    </Button>
  );
}

export function AddToObjective({
  objective,
  className,
}: {
  objective: Pick<Objective, "id" | "name" | "kpis" | "permissions">;
  className?: string;
}) {
  const { t } = useLingui();
  const router = useRouter();
  if (!canAddKpi(objective)) return null;
  const { name } = objective;
  const label = t`Add KPI to ${name}`;
  const openForm = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    void router.navigate({
      to: "/objectives/$objectiveId/kpis/new",
      params: { objectiveId: objective.id },
      state: { goalReturn: router.state.location.href },
    });
  };
  return (
    <a
      href={`/objectives/${objective.id}/kpis/new`}
      draggable={false}
      aria-label={label}
      title={label}
      className={buttonVariants({
        variant: "ghost",
        size: "icon",
        className: cn("text-muted-foreground", className),
      })}
      onClick={openForm}
    >
      <PlusIcon aria-hidden="true" />
    </a>
  );
}
