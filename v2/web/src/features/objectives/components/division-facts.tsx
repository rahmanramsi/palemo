import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import { ActiveDivisionLink } from "@/app/active-division";
import type { Division } from "@/api/generated/model/division";
import { useMissionSummary } from "@/features/objectives/missions";
import { currentYear } from "@/features/objectives/year";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";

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
  section: "objectives" | "kpis" | "members" | "teams",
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
          <ActiveDivisionLink
            divisionId={division.id}
            to="/division/members"
            search={{ year: yearOfLinks }}
            activeOptions={{ exact: true, includeSearch: true }}
            className={countLinkClass}
          >
            {format.number(division.member_count)}
          </ActiveDivisionLink>
        ),
    },
    {
      label: t`Objectives ${year}`,
      value:
        section === "objectives" || objectiveCount === undefined ? (
          <span className="font-numeric tabular-nums">{objectiveCountText}</span>
        ) : (
          <ActiveDivisionLink
            divisionId={division.id}
            to="/division"
            search={{ year: yearOfLinks }}
            activeOptions={{ exact: true, includeSearch: true }}
            className={countLinkClass}
          >
            {objectiveCountText}
          </ActiveDivisionLink>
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

export function setsUpDivision(division: Division): boolean {
  return (
    division.permissions.can_manage_supervisors === true ||
    division.permissions.can_archive === true
  );
}
