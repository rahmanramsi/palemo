// Key facts of the division frame (supervisors, members, objectives this year, teams, updated),
// split from division-header.tsx.
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
import { currentYear } from "@/features/objectives/year";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";

/**
 * Number of key facts the skeleton reserves: Teams is a fact only for whoever sets the division up
 * (it links to the Teams page, F-r7-033), so the /me hint `manage_organization` decides.
 */
export const factCount = (setsUpDivisions: boolean) => (setsUpDivisions ? 5 : 4);

const countLinkClass =
  "font-numeric rounded-sm text-foreground tabular-nums underline underline-offset-4 hover:text-primary";

/** "+n" after the first supervisor: a button opening the full list (fixed size, no shift). */
function AllSupervisors({ names, others }: { names: string[]; others: number }) {
  const { t } = useLingui();
  const count = names.length;
  return (
    <Popover>
      <PopoverTrigger
        // Label-in-name (WCAG 2.5.3): the accessible name starts with the visible "+n".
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

export function useDivisionFacts(
  division: Division,
  section: "objectives" | "kpis" | "members" | "teams",
) {
  const { t } = useLingui();
  const format = useFormat();
  const onTeamsPage = section === "teams";
  // `objective_count` counts the current year in the organization time zone (API).
  const year = currentYear();
  const plainCount = (n: number) => (
    <span className="font-numeric tabular-nums">{format.number(n)}</span>
  );
  const names = division.supervisors.map((s) => s.name);
  const first = names[0];
  const others = names.length - 1;
  // One line (the skeleton reserves one): the first name + a "+n" button whose popover lists every
  // supervisor (tap and keyboard, UX §6.5).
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
    // Counts open the sibling page that lists them; on that page itself they are plain numbers.
    {
      label: t`Members`,
      value:
        section === "members" ? (
          plainCount(division.member_count)
        ) : (
          <Link
            to="/division/members"
            search={{ division: division.id }}
            className={countLinkClass}
          >
            {format.number(division.member_count)}
          </Link>
        ),
    },
    {
      label: t`Objectives ${year}`,
      value:
        section === "objectives" ? (
          plainCount(division.objective_count)
        ) : (
          <Link to="/division" search={{ division: division.id, year }} className={countLinkClass}>
            {format.number(division.objective_count)}
          </Link>
        ),
    },
    // Teams: only where the count leads somewhere (D-6, F-r7-033): the Teams page is for whoever
    // sets the division up (`can_manage_supervisors`, display only). Others have no team list
    // (api-gaps F-r7-033), so a bare count would be a dead end.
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

/**
 * Whoever sets the division up (admins): `can_manage_supervisors`, or `can_archive` while the
 * division is archived (every flag but `can_view_dashboard` and `can_archive` is false then), so
 * its Teams page stays reachable read-only. Display only.
 */
export function setsUpDivision(division: Division): boolean {
  return (
    division.permissions.can_manage_supervisors === true ||
    division.permissions.can_archive === true
  );
}
