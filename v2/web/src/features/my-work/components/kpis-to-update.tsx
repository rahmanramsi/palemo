// My work › "KPIs to update" (PLAN §4, contract-web.md §D; owner decision 2026-12-13): the caller's
// KPIs whose check-in is due or late (`GET /kpis?pic_id=me&needs_checkin=true`), above the task
// feed and only when the list is not empty. Late rows (`checkin_overdue`) come first with a
// "Check-in late" badge (not "Late", the risk bucket). "Add check-in" opens the shared check-in dialog (`?kpi=<id>&checkin=new`); "Fill all (n)"
// (`?checkin=all`) walks the list in order with the same dialog (snapshot taken when it starts).
import { Plural, useLingui } from "@lingui/react/macro";
import { ClockIcon, ListChecksIcon, PlusIcon } from "lucide-react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { periodLabelOf, usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ErrorState } from "@/shared/async/error-state";
import { HelpPopover } from "@/shared/display/help-popover";
import { KpiLink } from "@/shared/display/kpi-link";
import { StatusBadge } from "@/shared/display/status-badge";

/** Late first, then the API's order (stable). Ordering only; every flag is the API's. */
export function orderKpisToUpdate(items: readonly KpiWithObjective[]): KpiWithObjective[] {
  return items.toSorted((a, b) => Number(b.kpi.checkin_overdue) - Number(a.kpi.checkin_overdue));
}

/** Rows the caller may check in (PIC: always; display hint only, the API decides). */
export function canCheckin(kpi: Kpi) {
  return kpi.permissions?.can_checkin !== false;
}

/** "Period ‹due period›" (`due_period_start`, the API's); nothing when no period is due. */
export function DuePeriod({ kpi, label }: { kpi: Kpi; /** Default "Period". */ label?: string }) {
  const { t } = useLingui();
  const periodText = usePeriodText();
  const start = kpi.due_period_start;
  if (!start) return null;
  const period = periodText(periodLabelOf(start, kpi.frequency), true);
  return (
    <span className="text-sm text-muted-foreground">
      {label ?? t`Period`} <span className="text-foreground">{period}</span>
    </span>
  );
}

export function KpisToUpdate({
  items,
  error,
  onRetry,
  onCheckin,
  onFillAll,
}: {
  /** Already ordered (`orderKpisToUpdate`). */
  items: readonly KpiWithObjective[];
  error: unknown;
  onRetry: () => void;
  onCheckin: (kpiId: string) => void;
  onFillAll: () => void;
}) {
  const { t } = useLingui();
  if (error && items.length === 0) {
    return (
      <ErrorState error={error} title={t`KPIs to update couldn’t be loaded`} onRetry={onRetry} />
    );
  }
  if (items.length === 0) return null;
  const fillable = items.filter((row) => canCheckin(row.kpi)).length;
  return (
    <section aria-labelledby="kpis-to-update-heading" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2 id="kpis-to-update-heading" className="font-heading text-lg font-semibold">
            {t`KPIs to update`}{" "}
            <span className="font-numeric text-muted-foreground tabular-nums">{items.length}</span>
          </h2>
          <HelpPopover label={t`KPIs to update`}>
            {t`From 6 days before a period ends. Late from day 7 after it ends.`}
          </HelpPopover>
        </div>
        {fillable > 1 ? (
          <Button variant="outline" onClick={onFillAll} className="pointer-coarse:h-11">
            <ListChecksIcon aria-hidden="true" data-icon="inline-start" />
            {t`Fill all (${fillable})`}
          </Button>
        ) : null}
      </div>
      <ul className="grid grid-cols-1 divide-y rounded-xl border bg-card">
        {items.map(({ kpi, objective }) => {
          const name = kpi.name;
          const missing = kpi.missing_checkin_count;
          return (
            <li
              key={kpi.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3"
            >
              <div className="grid min-w-0 flex-1 basis-60 gap-1">
                <KpiLink kpiId={kpi.id} className="font-medium">
                  {kpi.name}
                </KpiLink>
                <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                  {objective.name}
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {kpi.checkin_overdue ? (
                    <StatusBadge tone="late" icon={ClockIcon}>
                      {t`Check-in late`}
                    </StatusBadge>
                  ) : null}
                  <DuePeriod kpi={kpi} />
                  {missing > 1 ? (
                    <span className="font-numeric text-sm text-muted-foreground tabular-nums">
                      <Plural
                        value={missing}
                        one="# period without check-in"
                        other="# periods without check-in"
                      />
                    </span>
                  ) : null}
                </div>
              </div>
              {canCheckin(kpi) ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCheckin(kpi.id)}
                  aria-label={t`Add check-in for ${name}`}
                  className="pointer-coarse:h-11"
                >
                  <PlusIcon aria-hidden="true" data-icon="inline-start" />
                  {t`Add check-in`}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
