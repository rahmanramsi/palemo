import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { PersonalScoreRow } from "@/api/generated/model/personalScoreRow";
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { PersonName } from "@/features/dashboard/components/person-name";
import { KpiMenu } from "@/features/dashboard/components/kpi-menu";
import { NotMeasured } from "@/features/dashboard/components/not-measured";
import { useDivisionPeopleScores } from "@/features/scores/queries";
import { cardClass } from "@/shared/components/card";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

type Row = { person: PersonalScoreRow } | { withoutPic: number };

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3";

export function PeopleScores({
  divisionId,
  year,
  yearEnded,
}: {
  divisionId: string;
  year: number;
  yearEnded: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const query = useDivisionPeopleScores(divisionId, year);
  const data = query.data?.division.id === divisionId ? query.data : undefined;
  const rows: Row[] | undefined = data && [
    ...data.items.map((person) => ({ person })),
    ...(data.kpis_without_pic > 0 ? [{ withoutPic: data.kpis_without_pic }] : []),
  ];
  const percent = (value: number | null) => (
    <span className="font-numeric tabular-nums">
      {value === null ? <NotMeasured /> : format.percentExact(value)}
    </span>
  );
  const name = (row: Row) =>
    "person" in row ? (
      <Link
        to="/scores/$userId"
        params={{ userId: row.person.person.id }}
        search={{ from: "overview", year }}
        className={cn(linkClass, "inline-flex max-w-full pointer-coarse:min-h-11")}
      >
        <PersonName name={row.person.person.name} />
      </Link>
    ) : (
      <span className="text-muted-foreground">{t`No PIC`}</span>
    );
  const kpis = (row: Row) =>
    "person" in row ? (
      percent(row.person.kpi_average)
    ) : (
      <KpiMenu
        divisionId={divisionId}
        year={year}
        filter={{ without_pic: true }}
        count={row.withoutPic}
        heading={t`KPIs without a PIC`}
        label={plural(row.withoutPic, { one: "# KPI", other: "# KPIs" })}
      />
    );
  const status = (person: PersonalScoreRow) => {
    if (person.set_at) {
      const setOn = format.timestampDate(person.set_at);
      return t`Set ${setOn}`;
    }
    return yearEnded && person.score !== null
      ? t({ message: "Not set", context: "final score" })
      : null;
  };
  const score = (person: PersonalScoreRow) => {
    const state = status(person);
    return (
      <span className="grid">
        <span className="font-medium">{percent(person.score)}</span>
        {state ? <span className="text-xs text-muted-foreground">{state}</span> : null}
      </span>
    );
  };
  const missing = (person: PersonalScoreRow) => (
    <span className="font-numeric tabular-nums">
      {person.missing_periods > 0 ? format.number(person.missing_periods) : "–"}
    </span>
  );
  const ofPerson = (cell: (person: PersonalScoreRow) => React.ReactNode) => (row: Row) =>
    "person" in row ? cell(row.person) : null;
  const columns: DataTableColumn<Row>[] = [
    { id: "name", header: t`Name`, rowHeader: true, minWidth: "12rem", cell: name },
    { id: "kpis", header: t`KPI`, width: "7rem", grow: 14, align: "end", cell: kpis },
    {
      id: "projects",
      header: t`Projects`,
      width: "7rem",
      grow: 12,
      align: "end",
      cell: ofPerson((p) => (
        <span className="font-numeric tabular-nums">{pointsText(p.project_points)}</span>
      )),
    },
    {
      id: "missing",
      header: t`Periods not filled`,
      width: "9rem",
      grow: 14,
      align: "end",
      cell: ofPerson(missing),
    },
    {
      id: "score",
      header: t`Final score`,
      width: "10rem",
      grow: 20,
      align: "end",
      cell: ofPerson(score),
    },
  ];
  return (
    <section aria-labelledby="people-scores" className="grid min-w-0 content-start gap-3">
      <SectionHeading
        id="people-scores"
        title={t`People`}
        more={
          <>
            {yearEnded ? null : <span>{t`Provisional`}</span>}
            {data?.truncated ? <span>{t`First ${format.number(data.items.length)}`}</span> : null}
          </>
        }
      />
      <DataTable<Row>
        caption={t`People`}
        errorTitle={t`People couldn’t be loaded`}
        query={{
          data: rows ? { items: rows, next_cursor: null, prev_cursor: null } : undefined,
          error: query.error,
          isPending: !data && !query.error,
          isPlaceholderData: query.isPlaceholderData,
          refetch: query.refetch,
        }}
        getRowKey={(row) => ("person" in row ? row.person.person.id : "without-pic")}
        skeletonRows={5}
        rowClassName="h-14"
        cardSkeletonClassName="h-28"
        columns={columns}
        renderCard={(row) => (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 rounded-xl border bg-card p-3 text-sm">
            {name(row)}
            {"person" in row ? (
              <>
                <span className="text-end">{score(row.person)}</span>
                <span className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  <span>
                    {t`KPI`} <span className="text-foreground">{kpis(row)}</span>
                  </span>
                  <span>
                    {t`Projects`}{" "}
                    <span className="font-numeric text-foreground tabular-nums">
                      {pointsText(row.person.project_points)}
                    </span>
                  </span>
                  {row.person.missing_periods > 0 ? (
                    <span>
                      {t`Periods not filled`}{" "}
                      <span className="text-foreground">{missing(row.person)}</span>
                    </span>
                  ) : null}
                </span>
              </>
            ) : (
              kpis(row)
            )}
          </div>
        )}
        empty={
          <p className={cn(cardClass, "px-4 py-3 text-sm text-muted-foreground")}>
            {t`No people in this division`}
          </p>
        }
      />
    </section>
  );
}
