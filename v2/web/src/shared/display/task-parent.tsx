import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { FolderKanbanIcon, GaugeIcon, InboxIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { TaskContext } from "@/api/generated/model/taskContext";
import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

const linkClass =
  "rounded-lg font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Compact rows stay on one line so the name takes the remaining width. */
const row = (compact: boolean) =>
  cn("flex items-center gap-x-1.5 text-sm", compact ? "min-w-0 flex-nowrap" : "flex-wrap");

// A long KPI / objective / project name is clamped (2 lines, 1 in compact cards) so one row or card
// doesn't grow to 6–9 lines; the full name stays in the text (screen readers) and `title`. The clamp
// sits on an inner span: callers may restyle the link itself (review cards make it inline-flex).
// `dir="auto"`: a name in another script (Arabic, Hebrew) gets its own base direction.
function Clamped({ compact, children }: { compact: boolean; children: ReactNode }) {
  return (
    <span
      dir="auto"
      // Compact: one line cut at the available width (a -webkit-box clamp inside a shrinking flex
      // item collapsed to the first word, F-after-055).
      className={cn(compact ? "block truncate" : "line-clamp-2 [overflow-wrap:anywhere]")}
    >
      {children}
    </span>
  );
}

/**
 * Where the task belongs, linked: KPI → KPI detail (`/kpis/<id>`), project → `/projects/<id>`, or "Standalone task".
 */
export function TaskParent({
  context,
  compact = false,
  className,
}: {
  context: TaskContext;
  /** Cards: hide the objective and division names. */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const division = context.division_name;
  if (context.type === "kpi" && context.kpi_id) {
    const kpi = context.kpi_name ?? t`KPI`;
    return (
      <p className={cn(row(compact), className)}>
        <GaugeIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground">{t`KPI`}</span>
        <KpiLink
          kpiId={context.kpi_id}
          title={kpi}
          className={cn(linkClass, "min-w-0", compact && "flex-1")}
        >
          <Clamped compact={compact}>{kpi}</Clamped>
        </KpiLink>
        {!compact && context.objective_name ? (
          <span title={context.objective_name} className="min-w-0 text-muted-foreground">
            <Clamped compact={compact}>· {context.objective_name}</Clamped>
          </span>
        ) : null}
        {compact ? null : <span className="text-muted-foreground">· {division}</span>}
      </p>
    );
  }
  if (context.type === "project" && context.project_id) {
    const project = context.project_name ?? t`Project`;
    return (
      <p className={cn(row(compact), className)}>
        <FolderKanbanIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground">{t`Project`}</span>
        <Link
          to="/projects/$projectId"
          params={{ projectId: context.project_id }}
          title={project}
          className={cn(linkClass, "min-w-0", compact && "flex-1")}
        >
          <Clamped compact={compact}>{project}</Clamped>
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
