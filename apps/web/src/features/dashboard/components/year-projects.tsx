import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import type { DashboardYearProject } from "@/api/generated/model/dashboardYearProject";
import { Section, type QueryState } from "@/features/dashboard/components/division-top-lists";
import { ProjectResult } from "@/features/dashboard/components/project-result";
import { useFormat } from "@/shared/lib/format";

export function YearProjects({
  query,
  data,
}: {
  query: QueryState;
  data: DashboardDivision | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const name = (p: DashboardYearProject) => (
    <Link
      to="/projects/$projectId"
      params={{ projectId: p.id }}
      className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
    >
      {p.name}
    </Link>
  );
  const date = (value: string | null) => (
    <span className="font-numeric tabular-nums">{value ? format.date(value) : "–"}</span>
  );
  return (
    <Section<DashboardYearProject>
      id="year-projects"
      title={t`Projects`}
      query={query}
      data={data}
      pick={(d) => d.year_projects}
      getRowKey={(p) => p.id}
      empty={t`No counted projects`}
      columns={[
        { id: "name", header: t`Project`, rowHeader: true, minWidth: "12rem", cell: name },
        { id: "due", header: t`Due date`, width: "9rem", grow: 14, cell: (p) => date(p.due_date) },
        {
          id: "finished",
          header: t`Finished`,
          width: "9rem",
          grow: 14,
          cell: (p) => date(p.completed_on),
        },
        {
          id: "result",
          header: t`Result`,
          width: "8rem",
          grow: 12,
          cell: (p) => <ProjectResult onTime={p.on_time} />,
        },
      ]}
      card={(p) => (
        <>
          {name(p)}
          <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
            <span>
              <span className="text-muted-foreground">{t`Due date`}</span> {date(p.due_date)}
            </span>
            <ProjectResult onTime={p.on_time} />
          </span>
        </>
      )}
    />
  );
}
