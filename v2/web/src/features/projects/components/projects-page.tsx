import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { LayoutTemplateIcon, PlusIcon } from "lucide-react";

import { isForbiddenError } from "@/api/client";
import type { Project } from "@/api/generated/model/project";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { useProjectAccess } from "@/features/projects/access";
import {
  DateRange,
  DivisionName,
  ProjectStatusBadge,
  TaskCount,
} from "@/features/projects/components/project-cells";
import {
  projectFilterKeys,
  ProjectsFilters,
} from "@/features/projects/components/projects-filters";
import { useProjectsList } from "@/features/projects/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskHeader } from "@/shared/display/risk-help";
import { RiskBadge } from "@/shared/display/status-badge";
import { cn } from "@/shared/lib/utils";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const title = msg`Projects`;

/**
 * Project name link. `dir="auto"`: a name in another script (Arabic, Hebrew) gets its own base
 * direction, so truncation cuts its logical end instead of hiding its start. `stretched`: on a phone
 * card the link's ::after covers the whole card (one target, my-task-card pattern).
 */
function ProjectLink({ project, stretched = false }: { project: Project; stretched?: boolean }) {
  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      dir="auto"
      className={cn(
        // Two lines, then clipped (full name in `title`): rows stay distinguishable (F-r3-028).
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
      title={project.name}
    >
      {project.name}
    </Link>
  );
}

/** Risk applies to active work only; other projects show a dash (read as "Not applicable"). */
function ProjectRisk({ project }: { project: Project }) {
  const { t } = useLingui();
  if (project.status === "active") return <RiskBadge risk={project.risk} />;
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t`Not applicable`}</span>
    </span>
  );
}

/** Projects list (journeys J-M2, J-V4; PLAN §4): risk status, filters in the URL, cursor pages. */
export function ProjectsPage() {
  const { t } = useLingui();
  const access = useProjectAccess();
  const list = useListSearch();
  useRememberListSearch();
  const { search, query } = useProjectsList();
  // One divisions request resolves every row's division name (no per-row requests).
  const divisions = useDivisionLookup();

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = Boolean(search.q || search.status || search.risk || search.division_id);
  const newButton = (
    <Link to="/projects/new" className={buttonVariants({ className: "pointer-coarse:h-11" })}>
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create project`}
    </Link>
  );
  const progressLabel = (p: Project) => t`Progress of ${p.name}`;

  return (
    <>
      <PageHeader
        title={title}
        actions={
          <>
            {access.canManageTemplates ? (
              // A text label on every width (D-1: no icon-only business action, F-r3-042); both
              // buttons still fit one row at 360 px.
              <Link
                to="/projects/templates"
                className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
              >
                <LayoutTemplateIcon aria-hidden="true" data-icon="inline-start" />
                {t`Project templates`}
              </Link>
            ) : null}
            {access.canCreate ? newButton : null}
          </>
        }
      />

      <div className="grid gap-4">
        <ProjectsFilters />
        <DataTable<Project>
          caption={t`Projects`}
          errorTitle={t`Projects couldn’t be loaded`}
          query={query}
          getRowKey={(p) => p.id}
          paginationLabel={t`Projects pages`}
          columns={[
            {
              // No width: the name takes the space left, at least 11.5rem, so the row fits the
              // 1280 content width (~56rem) without scrolling (F-r3-028, F-r4-009).
              id: "name",
              header: t`Name`,
              minWidth: "11.5rem",
              rowHeader: true,
              cell: (p) => <ProjectLink project={p} />,
            },
            {
              id: "division",
              header: t`Division`,
              width: "7.5rem",
              skeletonWidth: "6rem",
              cell: (p) => (
                <DivisionName
                  lookup={divisions.data}
                  divisionId={p.division_id}
                  isPending={divisions.isPending}
                />
              ),
            },
            {
              // Lifecycle and risk are two facts (W-34, W-37), as on the detail page and filters.
              id: "status",
              header: t`Status`,
              width: "7.5rem",
              skeletonWidth: "5rem",
              cell: (p) => <ProjectStatusBadge status={p.status} />,
            },
            {
              id: "risk",
              header: <RiskHeader kind="project" />,
              width: "7rem",
              skeletonWidth: "5rem",
              cell: (p) => <ProjectRisk project={p} />,
            },
            {
              id: "dates",
              header: t`Dates`,
              width: "11rem",
              skeletonWidth: "10rem",
              cell: (p) => <DateRange start={p.start_date} finish={p.finish_date} />,
            },
            {
              id: "progress",
              header: t`Progress`,
              width: "6rem",
              skeletonWidth: "5rem",
              // Value above the bar: both fit the column (F-r4-009: "100%" spilled into Tasks).
              // Without tasks there is no progress to draw: "No tasks", no empty track (W-11).
              cell: (p) =>
                p.tasks_total > 0 ? (
                  <ProgressBar stacked value={p.progress} label={progressLabel(p)} />
                ) : (
                  <span className="text-sm text-muted-foreground">{t`No tasks`}</span>
                ),
            },
            {
              id: "tasks",
              header: t`Tasks`,
              // "12 of 30" / "12 dari 30" on one line (F-r4-009).
              width: "5.75rem",
              align: "end",
              skeletonWidth: "3rem",
              // "3 of 8" under the Tasks header; empty without tasks ("No tasks" is in Progress).
              cell: (p) =>
                p.tasks_total > 0 ? (
                  <TaskCount compact done={p.tasks_done} total={p.tasks_total} />
                ) : null,
            },
          ]}
          renderCard={(p) => (
            <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <ProjectLink project={p} stretched />
                  <p className="text-sm text-muted-foreground">
                    <DivisionName
                      lookup={divisions.data}
                      divisionId={p.division_id}
                      isPending={divisions.isPending}
                    />
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <ProjectStatusBadge status={p.status} />
                  {p.status === "active" ? <RiskBadge risk={p.risk} /> : null}
                </div>
              </div>
              {p.tasks_total > 0 ? (
                <ProgressBar value={p.progress} label={progressLabel(p)} />
              ) : null}
              <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                <DateRange start={p.start_date} finish={p.finish_date} />
                <TaskCount done={p.tasks_done} total={p.tasks_total} />
              </p>
            </div>
          )}
          cardSkeletonClassName="h-[8.75rem]"
          empty={
            hasFilters ? (
              <EmptyState
                kind="no-results"
                onClearFilters={() => list.clearFilters(projectFilterKeys)}
              />
            ) : (
              <EmptyState
                kind="no-data"
                title={t`No projects yet`}
                action={access.canCreate ? newButton : undefined}
              />
            )
          }
        />
      </div>
    </>
  );
}
