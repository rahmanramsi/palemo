import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { useSession } from "@/app/session";
import { useDashboardDivision } from "@/features/dashboard/queries";
import { useMissionSummary } from "@/features/objectives/missions";
import { currentYear } from "@/features/objectives/year";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SkeletonText } from "@/shared/async/skeletons";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { usePermissions } from "@/shared/lib/permissions";

export function useExpectedActionFactCount(divisionId: string | undefined): number {
  const { me } = useSession();
  const permissions = usePermissions();
  if (permissions?.manage_objectives !== true) return 0;
  const supervises = divisionId !== undefined && me?.supervised_division_ids.includes(divisionId);
  return supervises && permissions.review_tasks === true ? 3 : 2;
}

const countLinkClass =
  "font-numeric rounded-sm text-foreground tabular-nums underline underline-offset-4 hover:text-primary";

function AllSupervisors({ names, others }: { names: string[]; others: number }) {
  const { t } = useLingui();
  const count = names.length;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t`+${others}, show all ${count} supervisors`}
        className="font-numeric relative inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline after:absolute after:-inset-3 after:content-[''] pointer-fine:after:-inset-1"
      >
        {t`+${others}`}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-auto max-w-72">
        <PopoverTitle>{t`Supervisors`}</PopoverTitle>
        <ul className="grid gap-1 text-sm">
          {names.map((name, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">
              {name}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function useObjectiveCountOfYear(division: Division, year: number): number | undefined {
  const isCurrentYear = year === currentYear();
  const summary = useMissionSummary(isCurrentYear ? undefined : division.id, year);
  if (isCurrentYear) return division.objective_count;
  return summary.data?.items.reduce((sum, item) => sum + item.objective_count, 0);
}

export function useDivisionFacts(
  division: Division,
  section: "objectives" | "kpis" | "tasks" | "members" | "teams",
  selectedYear?: number | undefined,
) {
  const { t } = useLingui();
  const format = useFormat();
  const onTeamsPage = section === "teams";
  const year = selectedYear ?? currentYear();
  const yearOfLinks = year === currentYear() ? undefined : year;
  const objectiveCount = useObjectiveCountOfYear(division, year);
  const objectiveCountText = objectiveCount === undefined ? "–" : format.number(objectiveCount);
  const plainCount = (n: number) => (
    <span className="font-numeric tabular-nums">{format.number(n)}</span>
  );
  const names = division.supervisors.map((s) => s.name);
  const first = names[0];
  const others = names.length - 1;
  return [
    {
      label: names.length > 1 ? t`Supervisors` : t`Supervisor`,
      value: first ? (
        <span className="flex min-w-0 items-baseline gap-1">
          <span className="truncate">{first}</span>
          {others > 0 ? <AllSupervisors names={names} others={others} /> : null}
        </span>
      ) : (
        <span className="text-muted-foreground">{t`No supervisor`}</span>
      ),
    },
    {
      label: t`Members`,
      value:
        section === "members" ? (
          plainCount(division.member_count)
        ) : (
          <Link
            to="/division/members"
            search={{ division: division.id, year: yearOfLinks }}
            activeOptions={{ exact: true, includeSearch: true }}
            className={countLinkClass}
          >
            {format.number(division.member_count)}
          </Link>
        ),
    },
    {
      label: t`Objectives ${year}`,
      value:
        section === "objectives" || objectiveCount === undefined ? (
          <span className="font-numeric tabular-nums">{objectiveCountText}</span>
        ) : (
          <Link
            to="/division"
            search={{ division: division.id, year: yearOfLinks }}
            activeOptions={{ exact: true, includeSearch: true }}
            className={countLinkClass}
          >
            {objectiveCountText}
          </Link>
        ),
    },
    ...(setsUpDivision(division)
      ? [
          {
            label: t`Teams`,
            value: onTeamsPage ? (
              <span className="font-numeric tabular-nums">
                {format.number(division.team_count)}
              </span>
            ) : (
              <Link
                to="/org/divisions/$divisionId"
                params={{ divisionId: division.id }}
                className={countLinkClass}
              >
                {format.number(division.team_count)}
              </Link>
            ),
          },
        ]
      : []),
    {
      label: t`Updated`,
      value: <RelativeTime timestamp={division.updated_at} />,
    },
  ];
}

function ActionCount({
  value,
  link,
}: {
  value: number | undefined;
  link: (count: string) => ReactNode;
}) {
  const format = useFormat();
  if (value === undefined) return <SkeletonText width="2rem" />;
  const text = format.number(value);
  if (value === 0)
    return <span className="font-numeric text-muted-foreground tabular-nums">{text}</span>;
  return link(text);
}

export function useDivisionActionFacts(division: Division, selectedYear?: number | undefined) {
  const { t } = useLingui();
  const { me } = useSession();
  const permissions = usePermissions();
  const year = selectedYear ?? currentYear();
  const canViewDashboard = division.permissions.can_view_dashboard === true;
  const dashboard = useDashboardDivision(
    canViewDashboard ? division.id : "",
    year,
    canViewDashboard,
  );
  if (!canViewDashboard) return [];
  const data = dashboard.data?.division.id === division.id ? dashboard.data : undefined;
  const supervises = me?.supervised_division_ids.includes(division.id) === true;
  const reviews =
    supervises && permissions?.review_tasks === true
      ? [
          {
            label: t`Reviews waiting`,
            value: (
              <ActionCount
                value={me?.pending_reviews_count}
                link={(count) => (
                  <Link to="/reviews" className={countLinkClass}>
                    {count}
                  </Link>
                )}
              />
            ),
          },
        ]
      : [];
  return [
    ...reviews,
    {
      label: t`KPIs needing actuals`,
      value: (
        <ActionCount
          value={data?.kpis_needing_checkin}
          link={(count) => (
            <Link
              to="/division/kpis"
              search={{
                division: division.id,
                year: year === currentYear() ? undefined : year,
                needs_checkin: true,
              }}
              className={countLinkClass}
            >
              {count}
            </Link>
          )}
        />
      ),
    },
    {
      label: t`Overdue tasks`,
      value: (
        <ActionCount
          value={data?.overdue_task_count}
          link={(count) => (
            <Link
              to="/overview/overdue-tasks"
              search={{ division: division.id }}
              className={countLinkClass}
            >
              {count}
            </Link>
          )}
        />
      ),
    },
  ];
}

export function setsUpDivision(division: Division): boolean {
  return (
    division.permissions.can_manage_supervisors === true ||
    division.permissions.can_archive === true
  );
}
