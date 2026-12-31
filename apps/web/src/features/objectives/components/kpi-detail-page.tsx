import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, type LinkOptions } from "@tanstack/react-router";
import { useState } from "react";

import { getGetKpiQueryOptions } from "@/api/generated/endpoints/kpis/kpis";
import { useGetObjective } from "@/api/generated/endpoints/objectives/objectives";
import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { useSession } from "@/app/session";
import { usePreviousNavArea, useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { isKpiLate } from "@/features/objectives/components/kpi-cells";
import { KpiView } from "@/features/objectives/components/kpi-view";
import { useDivisionArea } from "@/features/objectives/division-area";
import { useKpiPagePanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { useFormat } from "@/shared/lib/format";
import { ListReader } from "@/shared/list-reader/list-reader";
import { ListRow } from "@/shared/list-reader/list-row";
import {
  ReaderBody,
  ReaderError,
  ReaderHeader,
  ReaderPending,
} from "@/shared/list-reader/reader-parts";

const routeApi = getRouteApi("/_app/kpis/$kpiId");

function useKpiCrumbs(objective: ObjectiveDetail | undefined, failed: boolean): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const area = { label: i18n._(divisionArea.label), link: { to: divisionArea.to } };
  if (!objective && failed) return [area];
  if (!objective) {
    const waiting = { ...area, pending: true };
    return divisionArea.parent ? [area, waiting, waiting] : [waiting, waiting];
  }
  const search = { division: objective.division_id, year: objective.year };
  const crumbs: DetailCrumb[] = [
    { label: objective.division_name, link: { to: "/division", search } },
    {
      label: objective.name,
      link: { to: "/objectives/$objectiveId", params: { objectiveId: objective.id } },
    },
  ];
  return divisionArea.parent ? [area, ...crumbs] : crumbs;
}

function SiblingRow({ kpi }: { kpi: KpiSummary }) {
  const { t } = useLingui();
  const format = useFormat();
  const unit = kpi.unit.trim();
  const target =
    kpi.target_value === null
      ? null
      : unit === "%"
        ? format.percentExact(kpi.target_value)
        : `${format.number(kpi.target_value)} ${unit}`.trim();
  const late = isKpiLate(kpi);
  return (
    <ListRow
      title={kpi.name}
      time={
        kpi.monitoring
          ? t`Monitoring only`
          : kpi.achievement === null
            ? "–"
            : format.percent(kpi.achievement)
      }
      snippet={target === null ? null : t`Target ${target}`}
      {...(late ? { state: t`Late`, stateTone: "late" as const } : {})}
    />
  );
}

const kpiLink = (kpiId: string): LinkOptions => ({ to: "/kpis/$kpiId", params: { kpiId } });

export function KpiDetailPage() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  const { kpiId } = routeApi.useParams();
  const query = useKpi(kpiId);
  const kpi = query.data;
  const { me } = useSession();
  const previousArea = usePreviousNavArea();
  const ownArea = previousArea === "/tasks" || previousArea === "/my-kpis" ? previousArea : null;
  const navArea =
    ownArea && (!kpi || (me !== null && kpi.pics.some((p) => p.id === me.user.id)))
      ? ownArea
      : area.to;
  useSetOwnedNavArea(navArea);

  const [listedObjectiveId, setListedObjectiveId] = useState(kpi?.objective_id);
  if (kpi && kpi.objective_id !== listedObjectiveId) setListedObjectiveId(kpi.objective_id);
  const objectiveQuery = useGetObjective(listedObjectiveId ?? "", {
    query: { enabled: Boolean(listedObjectiveId), retry: false },
  });
  const objective = objectiveQuery.data;
  const objectiveSettled = objective !== undefined || objectiveQuery.isError;
  const siblings = objective?.kpis ?? [];
  const listed = siblings.find((sibling) => sibling.id === kpiId);
  const name = kpi?.name ?? listed?.name;
  const crumbs = useOriginCrumbs(
    useKpiCrumbs(objective, objectiveQuery.isError || Boolean(query.error)),
  );
  const panels = useKpiPagePanels();

  if (!kpi && !listed && (query.error || !isRecordId(kpiId)))
    return (
      <DetailFallback
        actions={false}
        query={query}
        validId={isRecordId(kpiId)}
        objectName={t`KPI`}
        errorTitle={t`KPI couldn’t be loaded`}
        unavailable={{
          title: t`KPI not available`,
          list: { label: t`Go to ${areaName}`, link: { to: area.to } },
        }}
      />
    );

  const pending = name === undefined;
  return (
    <PageFrame
      title={name ?? t`KPI`}
      documentTitle={name ? `${name} – ${t`KPIs`}` : undefined}
      pending={pending}
      crumbs={crumbs}
      body="fill"
    >
      <ListReader<KpiSummary>
        name="objective-kpis"
        {...(listedObjectiveId ? { scrollKey: listedObjectiveId } : {})}
        listLabel={objective?.name ?? t`Objective`}
        readerLabel={t`KPI`}
        groups={[{ id: "kpis", label: t`KPIs`, count: siblings.length, items: siblings }]}
        getKey={(sibling) => sibling.id}
        linkTo={(sibling) => kpiLink(sibling.id)}
        renderRow={(sibling) => <SiblingRow kpi={sibling} />}
        selectedKey={kpiId}
        closeTo={
          listedObjectiveId
            ? { to: "/objectives/$objectiveId", params: { objectiveId: listedObjectiveId } }
            : { to: area.to }
        }
        onPrefetch={(id) => queryClient.prefetchQuery(getGetKpiQueryOptions(id))}
        query={{
          isPending: objectiveQuery.isPending && !objectiveQuery.isError,
          error: objectiveQuery.error,
          refetch: objectiveQuery.refetch,
        }}
        errorTitle={t`KPIs couldn’t be loaded`}
        empty={null}
      >
        {kpi && objectiveSettled ? (
          <>
            <ReaderHeader />
            <ReaderBody>
              <KpiView key={kpi.id} kpi={kpi} panels={panels} />
            </ReaderBody>
          </>
        ) : query.error ? (
          <ReaderError
            error={query.error}
            errorTitle={t`KPI couldn’t be loaded`}
            unavailableTitle={t`KPI not available`}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <ReaderPending />
        )}
      </ListReader>
    </PageFrame>
  );
}
