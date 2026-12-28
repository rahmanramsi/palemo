import { Trans, useLingui } from "@lingui/react/macro";
import type { RefObject } from "react";

import { useThisYear } from "@/features/dashboard/components/dashboard-controls";
import { LastValue, ShortValue } from "@/features/my-kpis/components/entry-value";
import { useEntry } from "@/features/my-kpis/components/use-entry";
import type { EntryTarget } from "@/features/my-kpis/entry-state";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { ListCard } from "@/shared/components/list-card";
import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

const rowGrid =
  "grid grid-cols-[minmax(0,1fr)_11rem_2.75rem] gap-x-2 px-4 max-lg:grid-rows-[auto_auto_1fr] lg:grid-cols-[minmax(0,1fr)_6rem_7rem_14rem_2.75rem] lg:gap-x-4 @6xl/kpis:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(6rem,1.5fr)_minmax(7rem,1.5fr)_17rem_2.75rem]";
const objectiveColumn = "hidden @6xl/kpis:block";
const objectiveBelowName = "@6xl/kpis:hidden";

function EntryTableRow({
  target,
  stillDue,
  sheet,
}: {
  target: EntryTarget;
  stillDue: boolean;
  sheet: EntrySheet;
}) {
  const { t } = useLingui();
  const { kpi, objective, overdue } = target;
  const thisYear = useThisYear();
  const { input, attach, alert, panel } = useEntry(target, sheet, stillDue);
  const objectiveText = (
    <>
      {objective.year === thisYear ? null : (
        <span className="font-numeric tabular-nums">{objective.year} · </span>
      )}
      {objective.name}
    </>
  );
  return (
    <tbody
      role="rowgroup"
      className="block border-t"
      data-entry-anchor={target.key}
      data-entry-kpi={kpi.id}
    >
      <tr role="row" className={cn(rowGrid, "pt-2.5 pb-1 lg:pt-1 lg:pb-0")}>
        <th
          role="rowheader"
          scope="row"
          className="col-span-full pb-1.5 text-left font-normal lg:col-span-1 lg:pb-1.5"
        >
          <KpiLink kpiId={kpi.id} className="font-medium">
            {kpi.name}
          </KpiLink>
          <span className="block text-xs [overflow-wrap:anywhere] text-muted-foreground">
            {overdue ? <span className="font-medium text-status-late">{t`Overdue`}</span> : null}
            <span className={objectiveBelowName}>
              {overdue ? " · " : null}
              {objectiveText}
            </span>
          </span>
        </th>
        <td
          role="cell"
          className={cn(
            "min-w-0 pt-2 [overflow-wrap:anywhere] text-muted-foreground",
            objectiveColumn,
          )}
        >
          {objectiveText}
        </td>
        <td
          role="cell"
          className="min-w-0 text-muted-foreground max-lg:col-start-1 max-lg:row-start-2 max-lg:text-xs lg:pt-2"
        >
          {kpi.target_value === null ? null : (
            <>
              <span className="lg:hidden">{t`Target`} </span>
              <ShortValue kpi={kpi} value={kpi.target_value} />
            </>
          )}
        </td>
        <td
          role="cell"
          className="min-w-0 text-muted-foreground max-lg:col-start-1 max-lg:row-start-3 max-lg:text-xs lg:pt-2"
        >
          <LastValue kpi={kpi} />
        </td>
        <td role="cell" className="min-w-0 max-lg:col-start-2 max-lg:row-span-2 max-lg:row-start-2">
          {input}
        </td>
        <td role="cell" className="max-lg:col-start-3 max-lg:row-span-2 max-lg:row-start-2">
          {attach}
        </td>
      </tr>
      {alert || panel ? (
        <tr role="row" className="block">
          <td role="cell" colSpan={6} className="grid gap-3 px-4 pb-3">
            {alert}
            {panel}
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

export function EntryTable({
  sheet,
  allFilled,
  headingRef,
}: {
  sheet: EntrySheet;
  allFilled: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useLingui();
  const { rows } = sheet;
  if (rows.length === 0 && !allFilled) return null;
  return (
    <ListCard
      id="kpi-entry-heading"
      headingRef={headingRef}
      data-entry-section=""
      title={
        rows.length === 0 ? (
          <Trans>All actuals are filled in</Trans>
        ) : (
          <>
            {t`To fill in`}{" "}
            <span className="font-numeric font-normal text-muted-foreground tabular-nums">
              {rows.length}
            </span>
          </>
        )
      }
    >
      {rows.length === 0 ? null : (
        <table role="table" aria-labelledby="kpi-entry-heading" className="block text-sm">
          <thead role="rowgroup" className="block max-lg:sr-only">
            <tr role="row" className={cn(rowGrid, "pb-2 text-left text-muted-foreground")}>
              <th role="columnheader" scope="col" className="font-normal">{t`KPI`}</th>
              <th
                role="columnheader"
                scope="col"
                className={cn("font-normal", objectiveColumn)}
              >{t`Objective`}</th>
              <th role="columnheader" scope="col" className="font-normal">{t`Target`}</th>
              <th role="columnheader" scope="col" className="font-normal">{t`Last`}</th>
              <th role="columnheader" scope="col" className="font-normal">{t`Actual`}</th>
              <th role="columnheader" scope="col" className="font-normal">
                <span className="sr-only">{t`Note and evidence`}</span>
              </th>
            </tr>
          </thead>
          {rows.map(({ target, stillDue }) => (
            <EntryTableRow key={target.key} target={target} stillDue={stillDue} sheet={sheet} />
          ))}
        </table>
      )}
    </ListCard>
  );
}
