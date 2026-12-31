import { Trans, useLingui } from "@lingui/react/macro";
import { useEffect, useRef, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { Button } from "@/components/ui/button";
import {
  isKpiLate,
  KpiCheckinState,
  KpiNotScored,
  KpiScore,
  KpiTargetValue,
  KpiValue,
  KpiWeight,
} from "@/features/objectives/components/kpi-cells";
import {
  useWeightEditor,
  type WeightEditorParts,
} from "@/features/objectives/components/weight-editor";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { KpiMenu } from "@/features/objectives/goals/goal-menus";
import { GoalLink } from "@/features/objectives/goals/goal-link";
import { useActualText } from "@/features/objectives/goals/use-actual-text";
import { useObjectiveKpis } from "@/features/objectives/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LateBadge, nameWithBadgeClass, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";

const headClass = "h-9 px-3 text-[0.8125rem] font-normal text-muted-foreground";
const cellClass = "border-t px-3 py-1.5 align-middle";

function KpiTitle({ kpi }: { kpi: KpiSummary }) {
  const { t } = useLingui();
  return (
    <span className={nameWithBadgeClass}>
      <GoalLink target={{ kind: "kpi", id: kpi.id }} className="line-clamp-2" title={kpi.name}>
        {kpi.name}
      </GoalLink>
      <KpiCheckinState kpi={kpi} />
      {isKpiLate(kpi) ? <LateBadge /> : null}
      {kpi.monitoring ? <StatusBadge>{t`Monitoring only`}</StatusBadge> : null}
    </span>
  );
}

type RowProps = {
  kpi: KpiSummary;
  objectiveId: string;
  editing: WeightEditorParts | null;
};

function CompactRow({ kpi, objectiveId, editing }: RowProps) {
  const { t } = useLingui();
  const actualText = useActualText();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t py-2 ps-4 pe-1.5">
      <KpiTitle kpi={kpi} />
      <span className={cn("row-span-2 self-start", editing && "invisible")}>
        <KpiMenu kpi={kpi} objectiveId={objectiveId} />
      </span>
      {kpi.monitoring ? null : <KpiScore kpi={kpi} />}
      <span className="col-start-1 flex min-h-9 flex-wrap items-center justify-between gap-x-3 text-[0.8125rem] text-muted-foreground tabular-nums pointer-coarse:min-h-11">
        <span className="min-w-0 [overflow-wrap:anywhere]">{actualText(kpi)}</span>
        {kpi.monitoring ? null : (
          <span className="flex shrink-0 items-center gap-2">
            {t`Weight`} {editing ? editing.input(kpi, "card") : <KpiWeight kpi={kpi} />}
          </span>
        )}
      </span>
    </li>
  );
}

function WideRow({ kpi, objectiveId, editing }: RowProps) {
  return (
    <tr className="h-13">
      <th scope="row" className={cn(cellClass, "ps-4 text-start font-normal")}>
        <KpiTitle kpi={kpi} />
      </th>
      <td className={cn(cellClass, "text-end")}>
        <KpiTargetValue kpi={kpi} />
      </td>
      <td className={cn(cellClass, "text-end")}>
        <KpiValue kpi={kpi} value={kpi.actual} />
      </td>
      <td className={cn(cellClass, "text-end")}>
        {kpi.monitoring ? (
          <KpiNotScored />
        ) : editing ? (
          editing.input(kpi, "row")
        ) : (
          <KpiWeight kpi={kpi} />
        )}
      </td>
      <td className={cn(cellClass, "ps-4")}>
        <KpiScore kpi={kpi} />
      </td>
      <td className={cn(cellClass, "px-1.5 text-end")}>
        <span className={cn(editing && "invisible")}>
          <KpiMenu kpi={kpi} objectiveId={objectiveId} />
        </span>
      </td>
    </tr>
  );
}

function KpiTable({ kpis, ...row }: Omit<RowProps, "kpi"> & { kpis: readonly KpiSummary[] }) {
  const { t } = useLingui();
  return (
    <table className="w-full table-fixed text-sm @max-[40rem]/kpis:hidden">
      <caption className="sr-only">{t`KPIs`}</caption>
      <thead>
        <tr>
          <th scope="col" className={cn(headClass, "ps-4 text-start")}>{t`KPI`}</th>
          <th scope="col" className={cn(headClass, "w-[16%] text-end")}>{t`Target`}</th>
          <th scope="col" className={cn(headClass, "w-[16%] text-end")}>{t`Actual to date`}</th>
          <th scope="col" className={cn(headClass, "w-26 text-end")}>{t`Weight`}</th>
          <th scope="col" className={cn(headClass, "w-[20%] ps-4 text-start")}>
            {t`Achievement`}
          </th>
          <th scope="col" className={cn(headClass, "w-13")}>
            <span className="sr-only">{t`Actions`}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {kpis.map((kpi) => (
          <WideRow key={kpi.id} kpi={kpi} {...row} />
        ))}
      </tbody>
    </table>
  );
}

function KpiRows({ compact, ...rows }: Parameters<typeof KpiTable>[0] & { compact: boolean }) {
  return (
    <>
      {compact ? null : <KpiTable {...rows} />}
      <ul className={compact ? undefined : "@min-[40rem]/kpis:hidden"}>
        {rows.kpis.map((kpi) => (
          <CompactRow
            key={kpi.id}
            kpi={kpi}
            objectiveId={rows.objectiveId}
            editing={rows.editing}
          />
        ))}
      </ul>
    </>
  );
}

type ShownSearch = { show?: unknown } | undefined;

function WeightForm({
  objective,
  kpis,
  onDone,
  children,
}: {
  objective: ObjectiveDetail;
  kpis: readonly Kpi[];
  onDone: () => void;
  children: (editing: WeightEditorParts) => ReactNode;
}) {
  const editing = useWeightEditor({ objective, kpis, onDone });
  return (
    <form {...editing.formProps}>
      <div className="px-4 empty:hidden">{editing.alert}</div>
      {children(editing)}
      {editing.bar}
      <DiscardChangesGuard
        dirty={editing.dirty}
        allows={(current, next) =>
          current.pathname === next.pathname &&
          (current.search as ShownSearch)?.show === (next.search as ShownSearch)?.show
        }
      />
    </form>
  );
}

export function ObjectiveKpis({
  objective,
  compact,
}: {
  objective: ObjectiveDetail;
  compact: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const query = useObjectiveKpis(objective.id);
  const { weightsFor, editWeights } = useGoalActions();
  const weightsRef = useRef<HTMLButtonElement>(null);
  const full = query.data?.items;
  const kpis: readonly KpiSummary[] = full ?? objective.kpis;
  const scored = kpis.filter((kpi) => !kpi.monitoring);
  const adjustable = objective.permissions?.can_manage_weights === true && scored.length > 1;
  const editing = adjustable && full !== undefined && weightsFor === objective.id;
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current && !editing) weightsRef.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);
  const count = objective.kpis.length;
  const rows = (parts: WeightEditorParts | null) => (
    <KpiRows compact={compact} kpis={kpis} objectiveId={objective.id} editing={parts} />
  );
  return (
    <section
      aria-labelledby={`kpis-of-${objective.id}`}
      className="@container/kpis min-w-0 rounded-lg border bg-card"
    >
      <div className="flex min-h-12 items-center justify-between gap-3 py-1.5 ps-4 pe-3 max-md:pe-1.5">
        <h3 id={`kpis-of-${objective.id}`} className="font-sans text-sm font-medium">
          <Trans>KPIs</Trans>
          {count > 0 ? (
            <span className="ms-2 font-normal text-muted-foreground tabular-nums">
              {format.number(count)}
            </span>
          ) : null}
        </h3>
        {adjustable ? (
          <Button
            ref={weightsRef}
            variant="ghost"
            className={editing ? "invisible" : undefined}
            onClick={() => editWeights(objective.id)}
          >
            {t`Set weights`}
          </Button>
        ) : null}
      </div>
      {query.error && !query.data ? (
        <div className="border-t p-4">
          <ErrorState
            title={t`KPIs couldn’t be loaded`}
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : kpis.length === 0 ? (
        <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
          {t`No KPIs yet`}
        </p>
      ) : editing ? (
        <WeightForm
          objective={objective}
          kpis={full.filter((kpi) => !kpi.monitoring)}
          onDone={() => editWeights(null)}
        >
          {rows}
        </WeightForm>
      ) : (
        rows(null)
      )}
    </section>
  );
}
