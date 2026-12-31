import { useLingui } from "@lingui/react/macro";

import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { PanelError, PanelPending } from "@/features/dashboard/panel/panel-parts";
import { KpiView, useKpiObjective } from "@/features/objectives/components/kpi-view";
import { useKpiSheetPanels, type KpiPanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { ReaderBody } from "@/shared/list-reader/reader-parts";

export function KpiContent({
  kpiId,
  panels,
  listed,
  recordIsPrimary = true,
  onGone,
}: {
  kpiId: string;
  panels: KpiPanels;
  listed?: KpiWithObjective | undefined;
  recordIsPrimary?: boolean;
  onGone: () => void;
}) {
  const { t } = useLingui();
  const query = useKpi(kpiId);
  const { settled } = useKpiObjective(query.data?.objective_id);
  const kpi = query.data ?? listed?.kpi;
  if (kpi && (settled || listed))
    return (
      <ReaderBody>
        <KpiView
          key={kpiId}
          kpi={kpi}
          knownObjective={listed?.objective}
          recordIsPrimary={recordIsPrimary}
          panels={panels}
          onDeleted={() => Promise.resolve(onGone())}
        />
      </ReaderBody>
    );
  if (query.error)
    return (
      <PanelError
        error={query.error}
        errorTitle={t`KPI couldn’t be loaded`}
        unavailableTitle={t`KPI not available`}
        onRetry={() => void query.refetch()}
      />
    );
  return <PanelPending />;
}

export function KpiRecord({ kpiId, onGone }: { kpiId: string; onGone: () => void }) {
  return <KpiContent kpiId={kpiId} panels={useKpiSheetPanels()} onGone={onGone} />;
}
