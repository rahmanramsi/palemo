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
  ProgressSummary,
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
import { ListOriginBreadcrumb } from "@/shared/detail/list-origin-breadcrumb";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskBadge } from "@/shared/display/status-badge";
import { completionPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { PicAvatars, PicCell } from "@/shared/display/pic-avatars";

const title = msg`Projects`;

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

function ProjectState({ project }: { project: Project }) {
  if (project.status === "active") return <RiskBadge risk={project.risk} />;
  return <ProjectStatusBadge status={project.status} />;
}

export function ProjectsPage() {
  const { t } = useLingui();
  const access = useProjectAccess();
  const list = useListSearch();
  useRememberListSearch();
  const { search, query } = useProjectsList();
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
  const singleDivision =
    Boolean(search.division_id) ||
    (divisions.data !== undefined &&
      !divisions.data.truncated &&
      divisions.data.options.length <= 1);

  return (
    <>
      <PageHeader
        title={title}
        breadcrumb={<ListOriginBreadcrumb listArea="/projects" current={t`Projects`} />}
        actions={
          <>
            {access.canManageTemplates ? (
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
              id: "name",
              header: t`Name`,
              minWidth: "11.5rem",
              rowHeader: true,
              cell: (p) => <ProjectLink project={p} />,
            },
            ...(singleDivision
              ? []
              : [
                  {
                    id: "division",
                    header: t`Division`,
                    width: "7.5rem",
                    skeletonWidth: "6rem",
                    cell: (p: Project) => (
                      <DivisionName
                        lookup={divisions.data}
                        divisionId={p.division_id}
                        isPending={divisions.isPending}
                      />
                    ),
                  },
                ]),
            {
              id: "pic",
              header: t`PIC`,
              width: "9rem",
              skeletonWidth: "6rem",
              cell: (p) => <PicCell people={p.pics} />,
            },
            {
              id: "status",
              header: t`Status`,
              width: "7.5rem",
              skeletonWidth: "5rem",
              cell: (p) => <ProjectState project={p} />,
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
              width: "9.5rem",
              skeletonWidth: "6rem",
              cell: (p) => (
                <ProgressSummary
                  done={p.tasks_done}
                  total={p.tasks_total}
                  label={progressLabel(p)}
                />
              ),
            },
          ]}
          renderCard={(p) => (
            <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <ProjectLink project={p} stretched />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <ProjectStatusBadge status={p.status} />
                  {p.status === "active" ? <RiskBadge risk={p.risk} /> : null}
                </div>
              </div>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                <p
                  className="line-clamp-2 text-sm text-muted-foreground"
                  title={divisions.data?.byId.get(p.division_id)?.name}
                >
                  <DivisionName
                    lookup={divisions.data}
                    divisionId={p.division_id}
                    isPending={divisions.isPending}
                  />
                </p>
                {p.pics.length > 0 ? (
                  <PicAvatars people={p.pics} withName className="w-fit text-sm" />
                ) : null}
              </div>
              {p.tasks_total > 0 ? (
                <ProgressBar
                  value={completionPercent(p.tasks_done, p.tasks_total)}
                  label={progressLabel(p)}
                />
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
