import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { FolderKanbanIcon, GaugeIcon, InboxIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { TaskContext } from "@/api/generated/model/taskContext";
import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

const linkClass =
  "rounded-lg font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const row = (compact: boolean, wrapName: boolean) =>
  cn(
    "flex gap-x-1.5 text-sm",
    wrapName ? "min-w-0 flex-wrap items-start" : "items-center",
    compact && !wrapName ? "min-w-0 flex-nowrap" : !compact && "flex-wrap",
  );

function Clamped({
  truncate,
  lines = 2,
  children,
}: {
  truncate: boolean;
  lines?: 2 | 3;
  children: ReactNode;
}) {
  return (
    <span
      dir="auto"
      className={cn(
        truncate
          ? "block truncate"
          : cn(lines === 3 ? "line-clamp-3" : "line-clamp-2", "[overflow-wrap:anywhere]"),
      )}
    >
      {children}
    </span>
  );
}

export function TaskParent({
  context,
  compact = false,
  wrapName = false,
  className,
}: {
  context: TaskContext;
  compact?: boolean;
  wrapName?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const truncate = compact && !wrapName;
  const iconClass = cn("size-4 shrink-0 text-muted-foreground", wrapName && "mt-0.5");
  const division = context.division_name;
  if (context.type === "kpi" && context.kpi_id) {
    const kpi = context.kpi_name ?? t`KPI`;
    return (
      <p className={cn(row(compact, wrapName), className)}>
        <GaugeIcon aria-hidden="true" className={iconClass} />
        <span className="text-muted-foreground">{t`KPI`}</span>
        <KpiLink
          kpiId={context.kpi_id}
          title={kpi}
          className={cn(linkClass, "min-w-0", compact && "flex-1", wrapName && "min-w-[12ch]")}
        >
          <Clamped truncate={truncate} lines={wrapName ? 3 : 2}>
            {kpi}
          </Clamped>
        </KpiLink>
        {!compact && context.objective_name ? (
          <span title={context.objective_name} className="min-w-0 text-muted-foreground">
            <Clamped truncate={truncate}>· {context.objective_name}</Clamped>
          </span>
        ) : null}
        {compact ? null : <span className="text-muted-foreground">· {division}</span>}
      </p>
    );
  }
  if (context.type === "project" && context.project_id) {
    const project = context.project_name ?? t`Project`;
    return (
      <p className={cn(row(compact, wrapName), className)}>
        <FolderKanbanIcon aria-hidden="true" className={iconClass} />
        <span className="text-muted-foreground">{t`Project`}</span>
        <Link
          to="/projects/$projectId"
          params={{ projectId: context.project_id }}
          title={project}
          className={cn(linkClass, "min-w-0", compact && "flex-1", wrapName && "min-w-[12ch]")}
        >
          <Clamped truncate={truncate} lines={wrapName ? 3 : 2}>
            {project}
          </Clamped>
        </Link>
        {compact ? null : <span className="text-muted-foreground">· {division}</span>}
      </p>
    );
  }
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground",
        className,
      )}
    >
      <InboxIcon aria-hidden="true" className="size-4 shrink-0" />
      <span>{t`Standalone task`}</span>
      {compact ? null : <span>· {division}</span>}
    </p>
  );
}
