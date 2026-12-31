import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { toast } from "@/components/ui/toast-manager";
import type { KpiCreate } from "@/api/generated/model/kpiCreate";
import { KpiForm, kpiFormCardClass } from "@/features/objectives/components/kpi-form";
import { useGoalReturnLink } from "@/features/objectives/goals/goal-return";
import { useCreateKpi, useUpdateKpi } from "@/features/objectives/mutations";
import { fetchLatestKpi, useKpi, useObjective } from "@/features/objectives/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailUnavailable } from "@/shared/detail/detail-states";

const newRoute = getRouteApi("/_app/objectives/$objectiveId/kpis/new");
const editRoute = getRouteApi("/_app/objectives/$objectiveId/kpis/$kpiId/edit");

function Frame({
  title,
  documentTitle,
  objectiveId,
  objectiveName,
  children,
}: {
  title: string;
  documentTitle?: string | undefined;
  objectiveId: string;
  objectiveName?: string | undefined;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <PageFrame
      title={title}
      documentTitle={documentTitle}
      crumbs={[
        {
          label: objectiveName ?? t`Objective`,
          link: { to: "/objectives/$objectiveId", params: { objectiveId } },
        },
      ]}
    >
      {children}
    </PageFrame>
  );
}

function FormSkeleton() {
  return (
    <div className={kpiFormCardClass}>
      <div className="grid grid-cols-1 gap-5 p-4">
        <SkeletonBlock className="h-16 rounded-lg" />
        <SkeletonBlock className="h-16 rounded-lg" />
        <SkeletonBlock className="h-40 rounded-lg" />
        <LoadingStatus />
      </div>
    </div>
  );
}

function NotAllowed() {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <LockIcon aria-hidden="true" className="size-4 shrink-0" />
      <Trans>View only</Trans>
    </p>
  );
}

function Unavailable({ kpi = false }: { kpi?: boolean }) {
  const { t } = useLingui();
  return (
    <DetailUnavailable
      title={kpi ? t`KPI not available` : t`Objective not available`}
      list={{ label: t`Go to Goals`, link: { to: "/division" } }}
    />
  );
}

export function KpiCreatePage() {
  const { t } = useLingui();
  const { objectiveId } = newRoute.useParams();
  const navigate = useNavigate();
  const returnLink = useGoalReturnLink(objectiveId);
  const objective = useObjective(objectiveId);
  const create = useCreateKpi(objectiveId);

  if (!isRecordId(objectiveId) || isUnavailableError(objective.error)) return <Unavailable />;
  const o = objective.data;
  return (
    <Frame title={t`Add KPI`} objectiveId={objectiveId} objectiveName={o?.name}>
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
        <KpiForm
          divisionId={o.division_id}
          cancelLink={returnLink()}
          submitLabel={t`Add KPI`}
          onSave={async (body) => {
            const kpi = await create(body as KpiCreate);
            const name = kpi.name;
            toast.add({ type: "success", title: t`KPI ${name} added` });
            skipNextDiscardGuard();
            void navigate({ ...returnLink(kpi.id), replace: true });
          }}
        />
      )}
    </Frame>
  );
}

export function KpiEditPage() {
  const { t } = useLingui();
  const { objectiveId, kpiId } = editRoute.useParams();
  const navigate = useNavigate();
  const returnLink = useGoalReturnLink(objectiveId);
  const queryClient = useQueryClient();
  const query = useKpi(kpiId);
  const objective = useObjective(objectiveId);
  const update = useUpdateKpi();

  const error = query.error ?? objective.error;
  const kpi = query.data;
  const o = objective.data;
  const mismatch = kpi !== undefined && kpi.objective_id !== objectiveId;
  if (!isRecordId(objectiveId) || isUnavailableError(objective.error)) return <Unavailable />;
  if (!isRecordId(kpiId) || isUnavailableError(query.error) || mismatch) return <Unavailable kpi />;
  return (
    <Frame
      title={t`Edit KPI`}
      documentTitle={kpi ? [kpi.name, t`Edit`, t`KPIs`].join(" – ") : undefined}
      objectiveId={objectiveId}
      objectiveName={o?.name}
    >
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
          divisionId={kpi.division_id}
          cancelLink={returnLink()}
          submitLabel={t`Save KPI`}
          onLoadLatest={() => void fetchLatestKpi(queryClient, kpiId)}
          onSave={async (body) => {
            if (Object.keys(body).length > 0) {
              await update(kpi, body);
              toast.add({ type: "success", title: t`KPI saved` });
            }
            skipNextDiscardGuard();
            void navigate({ ...returnLink(kpi.id), replace: true });
          }}
        />
      )}
    </Frame>
  );
}
