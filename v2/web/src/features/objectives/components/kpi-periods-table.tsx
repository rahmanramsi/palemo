// KPI detail: one row per period of the objective's year (`Kpi.periods`, R6): expected value,
// the period's check-in value, actual to date, note and who recorded it. Values are the API's
// (`expected`, `actual_to_date`); nothing is recomputed here. For a check-in KPI the caller may fill
// (`permissions.can_checkin`), each period that has started gets "Add" or "Edit"
// (`?checkin=new|edit&period=<start>`). This table is also the chart's text equivalent (UX §7.6).
import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, ChevronUpIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiPeriodValue } from "@/api/generated/model/kpiPeriodValue";
import { Button } from "@/components/ui/button";
import { KpiValue } from "@/features/objectives/components/kpi-cells";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { useIsMobile } from "@/shared/overlays/use-media-query";

/** Periods shown on phones before "Show all periods" (JR4-05). */
const PHONE_PERIODS = 3;

/**
 * Phones: the latest PHONE_PERIODS periods that have started (the year's first ones before any
 * has), so Tasks, Knowledge and Activity are not ~12 cards further down (JR4-05). From md the
 * table is compact and shows every period.
 */
function recentPeriods(periods: KpiPeriodValue[], today: string): KpiPeriodValue[] {
  const started = periods.filter((p) => p.period.start <= today);
  return started.length > 0 ? started.slice(-PHONE_PERIODS) : periods.slice(0, PHONE_PERIODS);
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
  const [showAll, setShowAll] = useState(false);
  const collapsible = isMobile && allPeriods.length > PHONE_PERIODS;
  const periods = collapsible && !showAll ? recentPeriods(allPeriods, today) : allPeriods;
  const query = {
    data: { items: periods, next_cursor: null, prev_cursor: null },
    error: null,
    isPending: false,
    isPlaceholderData: false,
    refetch: () => undefined,
  };

  const value = (v: number | null) => <KpiValue kpi={kpi} value={v} />;
  /** "‹name› · ‹date›" of the check-in (who recorded it, last change). */
  const by = (p: KpiPeriodValue) => {
    const c = p.checkin;
    if (!c) return null;
    const name = c.created_by_user?.name;
    const date = format.timestampDate(c.updated_at);
    return (
      <span className="[overflow-wrap:anywhere]">
        {name ? `${name} · ` : null}
        <span className="font-numeric tabular-nums">{date}</span>
      </span>
    );
  };
  const action = (p: KpiPeriodValue) => {
    if (!canCheckin || p.period.start > today) return null;
    const label = periodText(p.period.label, true);
    return p.checkin ? (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-11"
        aria-label={t`Edit check-in for ${label}`}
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
        aria-label={t`Add check-in for ${label}`}
        onClick={() => onCheckin("new", p.period.start)}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add`}
      </Button>
    );
  };

  // Fits the main column beside the aside (≈ 34rem at 1280 px), so the table shows from md (cards
  // only on phones): the note goes under the period, who recorded it under the check-in value.
  const columns: DataTableColumn<KpiPeriodValue>[] = [
    {
      id: "period",
      header: t`Period`,
      rowHeader: true,
      minWidth: "7.5rem",
      cell: (p) => (
        <span className="grid gap-0.5">
          <span className="font-medium">{periodText(p.period.label, true)}</span>
          {p.checkin?.note ? (
            <span className="text-xs font-normal [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
              {p.checkin.note}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: "expected",
      header: t`Expected`,
      align: "end",
      width: "6rem",
      cell: (p) => value(p.expected),
    },
    {
      id: "value",
      header: t`Check-in`,
      align: "end",
      width: "8rem",
      cell: (p) => (
        <span className="grid justify-items-end gap-0.5">
          {value(p.checkin?.value ?? null)}
          {p.checkin ? <span className="text-xs text-muted-foreground">{by(p)}</span> : null}
        </span>
      ),
    },
    {
      id: "actual",
      header: t`Actual to date`,
      align: "end",
      width: "6.5rem",
      cell: (p) => value(p.actual_to_date),
    },
    ...(canCheckin
      ? [
          {
            id: "actions",
            header: t`Actions`,
            headerHidden: true,
            align: "end" as const,
            width: "5rem",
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
              <dt className="text-muted-foreground">{t`Expected`}</dt>
              <dd className="min-w-0 text-right">{value(p.expected)}</dd>
              <dt className="text-muted-foreground">{t`Check-in`}</dt>
              <dd className="min-w-0 text-right">{value(p.checkin?.value ?? null)}</dd>
              <dt className="text-muted-foreground">{t`Actual to date`}</dt>
              <dd className="min-w-0 text-right">{value(p.actual_to_date)}</dd>
              {p.checkin ? (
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
          </div>
        )}
        empty={<EmptyState kind="no-data" title={t`No periods`} />}
      />
      {collapsible ? (
        // Stays rendered in both states, so focus never drops when it toggles.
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
