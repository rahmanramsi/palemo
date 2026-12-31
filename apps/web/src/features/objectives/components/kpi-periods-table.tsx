import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, ChevronUpIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiPeriodValue } from "@/api/generated/model/kpiPeriodValue";
import { Button } from "@/components/ui/button";
import { KpiValue } from "@/features/objectives/components/kpi-cells";
import { PeriodEvidence } from "@/features/objectives/components/period-evidence";
import {
  GiveFeedbackButton,
  PeriodFeedback,
} from "@/features/objectives/components/period-feedback";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PersonTime } from "@/shared/display/person-time";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const PHONE_PERIODS = 3;

function recentPeriods(periods: KpiPeriodValue[], today: string): KpiPeriodValue[] {
  const started = periods.filter((p) => p.period.start <= today);
  return started.length > 0 ? started.slice(-PHONE_PERIODS) : periods.slice(0, PHONE_PERIODS);
}

export function startedPeriods(periods: KpiPeriodValue[], today: string): KpiPeriodValue[] {
  const shown = periods.filter((p) => p.period.start <= today || p.checkin !== null);
  return shown.length > 0 ? shown : periods.slice(0, PHONE_PERIODS);
}

export function expectedMatchesTarget(kpi: Kpi): boolean {
  return (kpi.periods ?? []).every((p) => p.expected === kpi.target_value);
}

function isPic(kpi: Kpi, userId: string): boolean {
  return kpi.pics.some((p) => p.id === userId);
}

export function recordedByPic(kpi: Kpi, checkin: KpiCheckin): boolean {
  return (
    checkin.created_by_user !== null &&
    isPic(kpi, checkin.created_by) &&
    isPic(kpi, checkin.updated_by)
  );
}

export function recorderName(kpi: Kpi, checkin: KpiCheckin): string | undefined {
  const correctedByOther = isPic(kpi, checkin.created_by) && !isPic(kpi, checkin.updated_by);
  return correctedByOther ? undefined : checkin.created_by_user?.name;
}

const headClass =
  "h-9 px-3 text-end align-bottom text-[0.8125rem] font-normal text-muted-foreground";
const cellClass = "px-3 py-2.5 text-end align-top";

export function KpiPeriodsTable({
  kpi,
  canCheckin,
  onCheckin,
}: {
  kpi: Kpi;
  canCheckin: boolean;
  onCheckin: (mode: "new" | "edit", periodStart: string) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const today = todayInZone(format.timeZone);
  const allPeriods = kpi.periods ?? [];
  const isMobile = useIsMobile();
  const canGiveFeedback = kpi.permissions?.can_give_feedback === true;
  const [showAll, setShowAll] = useState(false);
  const phoneCollapsed =
    allPeriods.length > PHONE_PERIODS ? recentPeriods(allPeriods, today) : allPeriods;
  const collapsed = isMobile ? phoneCollapsed : startedPeriods(allPeriods, today);
  const collapsible = collapsed.length < allPeriods.length;
  const periods = showAll ? allPeriods : collapsed;
  const showExpected = !expectedMatchesTarget(kpi);
  const hasActions = canCheckin || canGiveFeedback;
  if (allPeriods.length === 0) return <EmptyState kind="no-data" title={t`No periods`} />;

  const value = (v: number | null) => <KpiValue kpi={kpi} value={v} />;
  const recordedBy = ({ checkin }: KpiPeriodValue) =>
    !checkin || recordedByPic(kpi, checkin) ? null : (
      <span className="flex max-w-full justify-end text-xs text-muted-foreground">
        <span className="sr-only">{t`Recorded`} </span>
        <PersonTime name={recorderName(kpi, checkin)} at={checkin.updated_at} />
      </span>
    );
  const recordAction = (p: KpiPeriodValue, label: string) => {
    if (!canCheckin || !p.can_checkin || p.period.start > today) return null;
    return p.checkin ? (
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground pointer-coarse:h-11"
        aria-label={t`Edit actual for ${label}`}
        onClick={() => onCheckin("edit", p.period.start)}
      >
        <PencilIcon aria-hidden="true" data-icon="inline-start" />
        {t`Edit`}
      </Button>
    ) : (
      <Button
        variant="outline"
        size="sm"
        className="pointer-coarse:h-11"
        aria-label={t`Record actual for ${label}`}
        onClick={() => onCheckin("new", p.period.start)}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t({ message: "Record", context: "period actual" })}
      </Button>
    );
  };
  const action = (p: KpiPeriodValue) => {
    const label = periodText(p.period.label, true);
    return (
      <span className="inline-flex flex-wrap justify-end gap-1">
        {canGiveFeedback && p.checkin ? (
          <GiveFeedbackButton kpiId={kpi.id} checkin={p.checkin} periodLabel={label} />
        ) : null}
        {recordAction(p, label)}
      </span>
    );
  };
  const extras = ({ checkin }: KpiPeriodValue): ReactNode => {
    if (!checkin) return null;
    if (!checkin.note && checkin.evidence_count === 0 && checkin.feedback_count === 0) return null;
    return (
      <div className="grid max-w-[66ch] min-w-0 grid-cols-1 gap-1">
        {checkin.note ? (
          <p className="text-[0.8125rem] [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
            {checkin.note}
          </p>
        ) : null}
        <PeriodEvidence kpiId={kpi.id} checkin={checkin} />
        <PeriodFeedback kpiId={kpi.id} checkin={checkin} />
      </div>
    );
  };

  const count = allPeriods.length;
  const columns = 3 + Number(showExpected) + Number(hasActions);
  return (
    <>
      <table className="hidden w-full text-sm tabular-nums @xl/reader:table [&_tr>*:first-child]:ps-0 [&_tr>*:last-child]:pe-0">
        <caption className="sr-only">{t`Periods`}</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className={cn(headClass, "text-start")}>{t`Period`}</th>
            {showExpected ? <th scope="col" className={headClass}>{t`Expected`}</th> : null}
            <th scope="col" className={headClass}>{t`Actual`}</th>
            <th scope="col" className={headClass}>{t`Actual to date`}</th>
            {hasActions ? (
              <th
                scope="col"
                className={cn(headClass, canCheckin && canGiveFeedback ? "w-54" : "w-30")}
              >
                <span className="sr-only">{t`Actions`}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => {
            const more = extras(p);
            return (
              <Fragment key={p.period.start}>
                <tr className={more ? undefined : "border-b"}>
                  <th
                    scope="row"
                    className="py-2.5 pe-3 text-start align-top font-medium whitespace-nowrap"
                  >
                    {periodText(p.period.label, true)}
                  </th>
                  {showExpected ? <td className={cellClass}>{value(p.expected)}</td> : null}
                  <td className={cn(cellClass, "max-w-44")}>
                    {value(p.checkin?.value ?? null)}
                    {recordedBy(p)}
                  </td>
                  <td className={cellClass}>{value(p.actual_to_date)}</td>
                  {hasActions ? <td className={cn(cellClass, "py-1.5")}>{action(p)}</td> : null}
                </tr>
                {more ? (
                  <tr className="border-b">
                    <td colSpan={columns} className="pb-2.5">
                      {more}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <ul
        aria-label={t`Periods`}
        className="divide-y border-y text-sm tabular-nums @xl/reader:hidden"
      >
        {periods.map((p) => (
          <li key={p.period.start} className="grid grid-cols-1 gap-1 py-2">
            <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
              <span className="font-medium">{periodText(p.period.label, true)}</span>
              {hasActions ? action(p) : null}
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:min-w-0 [&_dd]:text-end [&_dt]:text-muted-foreground">
              {showExpected ? (
                <>
                  <dt>{t`Expected`}</dt>
                  <dd>{value(p.expected)}</dd>
                </>
              ) : null}
              <dt>{t`Actual`}</dt>
              <dd>
                {value(p.checkin?.value ?? null)}
                {recordedBy(p)}
              </dd>
              <dt>{t`Actual to date`}</dt>
              <dd>{value(p.actual_to_date)}</dd>
            </dl>
            {extras(p)}
          </li>
        ))}
      </ul>
      {collapsible ? (
        <Button
          type="button"
          variant="ghost"
          className="w-full text-muted-foreground"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? (
            <ChevronUpIcon aria-hidden="true" data-icon="inline-start" />
          ) : (
            <ChevronDownIcon aria-hidden="true" data-icon="inline-start" />
          )}
          {showAll ? t`Show recent periods` : t`Show all periods (${count})`}
        </Button>
      ) : null}
    </>
  );
}
