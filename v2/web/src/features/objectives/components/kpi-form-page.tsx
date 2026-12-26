import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { toast } from "@/components/ui/toast-manager";
import type { KpiCreate } from "@/api/generated/model/kpiCreate";
import { KpiForm } from "@/features/objectives/components/kpi-form";
import { goalMapYearFrom } from "@/features/objectives/goal-map/kpi-return";
import { divisionListYearFrom } from "@/features/objectives/list-return";
import { useCreateKpi, useUpdateKpi } from "@/features/objectives/mutations";
import { fetchLatestKpi, useKpi, useObjective } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { useActiveDivisionId } from "@/app/active-division";
import { HelpPopover, LabelValue } from "@/shared/display/help-popover";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { BackLink } from "@/shared/components/back-link";
import { PageHeader } from "@/shared/components/page";
import { formColumnClass } from "@/shared/forms/form-page";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import {
  isRecordId,
  isUnavailableError,
  useRecordPageDocumentTitle,
} from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { useDivisionArea } from "@/features/objectives/division-area";

const newRoute = getRouteApi("/_app/objectives/$objectiveId/kpis/new");
const editRoute = getRouteApi("/_app/objectives/$objectiveId/kpis/$kpiId/edit");

function Frame({
  title,
  objectiveId,
  objectiveName,
  children,
}: {
  title: MessageDescriptor;
  objectiveId: string;
  objectiveName?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <BackLink to="/objectives/$objectiveId" params={{ objectiveId }} className="mb-0">
        {objectiveName ?? <Trans>Objective</Trans>}
      </BackLink>
      <PageHeader title={title} />
      {children}
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className={formColumnClass}>
      <SkeletonBlock className="h-16 rounded-lg" />
      <SkeletonBlock className="h-16 rounded-lg" />
      <SkeletonBlock className="h-40 rounded-lg" />
      <LoadingStatus />
    </div>
  );
}

function NotAllowed() {
  const { t } = useLingui();
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <LockIcon aria-hidden="true" className="size-4 shrink-0" />
      <Trans>View only</Trans>
      <HelpPopover label={t`View only`}>
        {t`KPIs are changed by the division’s supervisors, managers and admins. Past years are closed.`}
      </HelpPopover>
    </p>
  );
}

function Unavailable({ kpi = false }: { kpi?: boolean }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  return (
    <DetailUnavailable
      title={kpi ? t`KPI not available` : t`Objective not available`}
      list={{ label: t`Go to ${areaName}`, link: { to: area.to } }}
    />
  );
}

const createTitle = msg`Add KPI`;
const editTitle = msg`Edit KPI`;

export function KpiCreatePage() {
  const { t } = useLingui();
  const { objectiveId } = newRoute.useParams();
  const navigate = useNavigate();
  const router = useRouter();
  const activeDivisionId = useActiveDivisionId();
  const objective = useObjective(objectiveId);
  const create = useCreateKpi(objectiveId);

  if (!isRecordId(objectiveId) || isUnavailableError(objective.error)) return <Unavailable />;
  const o = objective.data;
  return (
    <Frame title={createTitle} objectiveId={objectiveId} objectiveName={o?.name}>
      {objective.isPending ? (
        <FormSkeleton />
      ) : !o ? (
        <ErrorState
          title={t`Objective couldn’t be loaded`}
          error={objective.error}
          onRetry={() => void objective.refetch()}
        />
      ) : o.permissions?.can_manage_kpis !== true ? (
        <NotAllowed />
      ) : (
        <>
          <div className="flex items-center gap-1">
            <LabelValue label={t`Weight`} value={t`Evenly split`} />
            <HelpPopover label={t`Weight`}>
              <Trans>
                Adding a KPI splits the weights of all KPIs in this objective evenly again.
              </Trans>
            </HelpPopover>
          </div>
          <KpiForm
            objectiveId={objectiveId}
            divisionId={o.division_id}
            submitLabel={t`Add KPI`}
            onSave={async (body) => {
              const kpi = await create(body as KpiCreate);
              const name = kpi.name;
              toast.add({ type: "success", title: t`KPI ${name} added` });
              skipNextDiscardGuard();
              const mapYear = goalMapYearFrom(router.state.location.state);
              if (mapYear !== null && o.division_id === activeDivisionId) {
                void navigate({
                  to: "/division",
                  search: { view: "map", year: mapYear === currentYear() ? undefined : mapYear },
                  state: { goalMapAddedKpi: { objectiveId, kpiId: kpi.id } },
                  replace: true,
                });
                return;
              }
              const listYear = divisionListYearFrom(router.state.location.state);
              if (listYear !== null && o.division_id === activeDivisionId) {
                void navigate({
                  to: "/division",
                  search: { year: listYear === currentYear() ? undefined : listYear },
                  state: { divisionListAdded: { objectiveId, kpiId: kpi.id } },
                  replace: true,
                });
                return;
              }
              void navigate({ to: "/objectives/$objectiveId", params: { objectiveId } });
            }}
          />
        </>
      )}
    </Frame>
  );
}

export function KpiEditPage() {
  const { t } = useLingui();
  const { objectiveId, kpiId } = editRoute.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useKpi(kpiId);
  const objective = useObjective(objectiveId);
  const update = useUpdateKpi();
  useRecordPageDocumentTitle(query.data?.name, t`Edit`, t`KPIs`);

  const error = query.error ?? objective.error;
  const kpi = query.data;
  const o = objective.data;
  const mismatch = kpi !== undefined && kpi.objective_id !== objectiveId;
  if (!isRecordId(objectiveId) || isUnavailableError(objective.error)) return <Unavailable />;
  if (!isRecordId(kpiId) || isUnavailableError(query.error) || mismatch) return <Unavailable kpi />;
  return (
    <Frame title={editTitle} objectiveId={objectiveId} objectiveName={o?.name}>
      {query.isPending || objective.isPending ? (
        <FormSkeleton />
      ) : !kpi || !o ? (
        <ErrorState
          error={error}
          onRetry={() => void Promise.all([query.refetch(), objective.refetch()])}
        />
      ) : o.permissions?.can_manage_kpis !== true ? (
        <NotAllowed />
      ) : (
        <KpiForm
          kpi={kpi}
          objectiveId={objectiveId}
          divisionId={kpi.division_id}
          submitLabel={t`Save KPI`}
          onLoadLatest={() => void fetchLatestKpi(queryClient, kpiId)}
          onSave={async (body) => {
            if (Object.keys(body).length > 0) {
              await update(kpi, body);
              toast.add({ type: "success", title: t`KPI saved` });
            }
            skipNextDiscardGuard();
            void navigate({ to: "/objectives/$objectiveId", params: { objectiveId } });
          }}
        />
      )}
    </Frame>
  );
}
