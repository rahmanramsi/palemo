import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";

import { isForbiddenError } from "@/api/client";
import type { Project } from "@/api/generated/model/project";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { useProjectAccess } from "@/features/projects/access";
import {
  DateRange,
  DivisionName,
  ProgressSummary,
  ProjectStatusBadge,
  isProjectLate,
  TaskCount,
} from "@/features/projects/components/project-cells";
import {
  projectFilterKeys,
  ProjectsFilters,
} from "@/features/projects/components/projects-filters";
import { useProjectsList } from "@/features/projects/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { BarActionLabel, barActionClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { useListOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, nameWithBadgeClass } from "@/shared/display/status-badge";
import { completionPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { PicAvatars, PicCell } from "@/shared/display/pic-avatars";

function ProjectLink({ project, stretched = false }: { project: Project; stretched?: boolean }) {
  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      dir="auto"
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
      title={project.name}
    >
      {project.name}
    </Link>
  );
}

export function ProjectsPage() {
  const { t } = useLingui();
  const access = useProjectAccess();
  const list = useListSearch();
  useRememberListSearch();
  const { search, query } = useProjectsList();
  const divisions = useDivisionLookup();
  const crumbs = useListOriginCrumbs("/projects");

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = Boolean(search.q || search.status || search.risk);
  const newButton = (
    <Link to="/projects/new" className={barActionClass}>
      <BarActionLabel icon={PlusIcon} label={t`Create project`} />
    </Link>
  );
  const onlyClosed = search.status === "completed" || search.status === "cancelled";
  const progressLabel = (p: Project) => t`Progress of ${p.name}`;

  return (
    <PageFrame title={t`Projects`} crumbs={crumbs} actions={access.canCreate ? newButton : null}>
      <ProjectsFilters />
      <DataTable<Project>
        cardsBelow="container"
        caption={t`Projects`}
        errorTitle={t`Projects couldn’t be loaded`}
        query={query}
        getRowKey={(p) => p.id}
        paginationLabel={t`Projects pages`}
        columns={[
          {
            id: "name",
            header: t`Name`,
            minWidth: "11.5rem",
            rowHeader: true,
            cell: (p) => (
              <span className={nameWithBadgeClass}>
                <ProjectLink project={p} />
                {isProjectLate(p) ? <LateBadge /> : null}
              </span>
            ),
          },
          {
            id: "pic",
            header: t`PIC`,
            width: "9rem",
            grow: 16,
            skeletonWidth: "6rem",
            cell: (p) =>
              p.status !== "active" && p.pics.length === 0 ? (
                <span className="sr-only">{t`No PIC`}</span>
              ) : (
                <PicCell people={p.pics} />
              ),
          },
          {
            id: "status",
            header: t`Status`,
            width: "7.5rem",
            grow: 10,
            skeletonWidth: "5rem",
            cell: (p) => <ProjectStatusBadge status={p.status} />,
          },
          {
            id: "dates",
            header: t`Dates`,
            width: "11rem",
            grow: 16,
            skeletonWidth: "10rem",
            cell: (p) => <DateRange start={p.start_date} finish={p.finish_date} />,
          },
          ...(onlyClosed
            ? []
            : [
                {
                  id: "progress",
                  header: t`Progress`,
                  width: "9.5rem",
                  grow: 18,
                  skeletonWidth: "6rem",
                  cell: (p: Project) =>
                    p.status === "active" ? (
                      <ProgressSummary
                        done={p.tasks_done}
                        total={p.tasks_total}
                        label={progressLabel(p)}
                      />
                    ) : (
                      <span className="sr-only">
                        <TaskCount labelled done={p.tasks_done} total={p.tasks_total} />
                      </span>
                    ),
                },
              ]),
        ]}
        renderCard={(p) => (
          <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <ProjectLink project={p} stretched />
              </div>
              {isProjectLate(p) ? <LateBadge /> : <ProjectStatusBadge status={p.status} />}
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
              {p.pics.length > 0 ? (
                <PicAvatars people={p.pics} withName className="w-fit text-sm" />
              ) : null}
            </div>
            {p.status === "active" && p.tasks_total > 0 ? (
              <ProgressBar
                showValue={false}
                value={completionPercent(p.tasks_done, p.tasks_total)}
                label={progressLabel(p)}
              />
            ) : null}
            <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
              <DateRange start={p.start_date} finish={p.finish_date} />
              {p.status === "active" ? (
                <TaskCount done={p.tasks_done} total={p.tasks_total} />
              ) : null}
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
              action={
                access.canCreate ? (
                  <Link to="/projects/new" className={buttonVariants()}>
                    <PlusIcon aria-hidden="true" data-icon="inline-start" />
                    {t`Create project`}
                  </Link>
                ) : undefined
              }
            />
          )
        }
      />
    </PageFrame>
  );
}
