import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, ChevronUpIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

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
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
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
  const query = {
    data: { items: periods, next_cursor: null, prev_cursor: null },
    error: null,
    isPending: false,
    isPlaceholderData: false,
    refetch: () => undefined,
  };

  const value = (v: number | null) => <KpiValue kpi={kpi} value={v} />;
  const by = (p: KpiPeriodValue) => {
    const c = p.checkin;
    if (!c || recordedByPic(kpi, c)) return null;
    const name = recorderName(kpi, c);
    const date = format.timestampDate(c.updated_at);
    return (
      <span className="[overflow-wrap:anywhere]">
        {name ? `${name} · ` : null}
        <span className="font-numeric tabular-nums">{date}</span>
      </span>
    );
  };
  const action = (p: KpiPeriodValue) => {
    const label = periodText(p.period.label, true);
    const feedback =
      canGiveFeedback && p.checkin ? (
        <GiveFeedbackButton kpiId={kpi.id} checkin={p.checkin} periodLabel={label} />
      ) : null;
    const record = recordAction(p, label);
    if (!feedback) return record;
    if (!record) return feedback;
    return (
      <span className="inline-flex flex-wrap justify-end gap-1">
        {feedback}
        {record}
      </span>
    );
  };
  const recordAction = (p: KpiPeriodValue, label: string) => {
    if (!canCheckin || !p.can_checkin || p.period.start > today) return null;
    return p.checkin ? (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-11"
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

  const columns: DataTableColumn<KpiPeriodValue>[] = [
    {
      id: "period",
      header: t`Period`,
      rowHeader: true,
      minWidth: "6.5rem",
      cell: (p) => (
        <span className="grid gap-0.5">
          <span className="font-medium">{periodText(p.period.label, true)}</span>
          {p.checkin?.note ? (
            <span className="text-xs font-normal [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
              {p.checkin.note}
            </span>
          ) : null}
          {p.checkin ? <PeriodEvidence kpiId={kpi.id} checkin={p.checkin} /> : null}
          {p.checkin ? <PeriodFeedback kpiId={kpi.id} checkin={p.checkin} /> : null}
        </span>
      ),
    },
    ...(showExpected
      ? [
          {
            id: "expected",
            header: t`Expected`,
            align: "end" as const,
            width: "6rem",
            cell: (p: KpiPeriodValue) => value(p.expected),
          },
        ]
      : []),
    {
      id: "value",
      header: t`Actual`,
      align: "end",
      width: "8rem",
      cell: (p) => {
        const recordedBy = by(p);
        return (
          <span className="grid justify-items-end gap-0.5">
            {value(p.checkin?.value ?? null)}
            {recordedBy ? (
              <span className="text-xs text-muted-foreground">{recordedBy}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "actual",
      header: t`Actual to date`,
      align: "end",
      width: "6.5rem",
      cell: (p) => value(p.actual_to_date),
    },
    ...(canCheckin || canGiveFeedback
      ? [
          {
            id: "actions",
            header: t`Actions`,
            headerHidden: true,
            align: "end" as const,
            width: canCheckin && canGiveFeedback ? "12rem" : "6.5rem",
            cell: action,
          },
        ]
      : []),
  ];

  const count = allPeriods.length;
  return (
    <>
      <DataTable<KpiPeriodValue>
        cardsBelow="md"
        caption={t`Periods`}
        errorTitle={t`Periods couldn’t be loaded`}
        query={query}
        getRowKey={(p) => p.period.start}
        columns={columns}
        renderCard={(p) => (
          <div className="grid gap-2 rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{periodText(p.period.label, true)}</span>
              {action(p)}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {showExpected ? (
                <>
                  <dt className="text-muted-foreground">{t`Expected`}</dt>
                  <dd className="min-w-0 text-right">{value(p.expected)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t`Actual`}</dt>
              <dd className="min-w-0 text-right">{value(p.checkin?.value ?? null)}</dd>
              <dt className="text-muted-foreground">{t`Actual to date`}</dt>
              <dd className="min-w-0 text-right">{value(p.actual_to_date)}</dd>
              {by(p) ? (
                <>
                  <dt className="text-muted-foreground">{t`Recorded by`}</dt>
                  <dd className="min-w-0 text-right text-sm">{by(p)}</dd>
                </>
              ) : null}
            </dl>
            {p.checkin?.note ? (
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
                {p.checkin.note}
              </p>
            ) : null}
            {p.checkin ? <PeriodEvidence kpiId={kpi.id} checkin={p.checkin} /> : null}
            {p.checkin ? <PeriodFeedback kpiId={kpi.id} checkin={p.checkin} /> : null}
          </div>
        )}
        empty={<EmptyState kind="no-data" title={t`No periods`} />}
      />
      {collapsible ? (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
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
