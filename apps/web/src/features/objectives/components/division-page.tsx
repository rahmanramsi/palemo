import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { usePageTitle } from "@/app/shell/use-page-title";
import { useDivisionArea } from "@/features/objectives/division-area";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";

export function DivisionPageProblem({
  divisionId,
  division,
  title,
}: {
  divisionId: string | null;
  title?: string;
  division: { error: unknown; refetch: () => unknown };
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const areaName = i18n._(divisionArea.label);
  const routeTitle = usePageTitle();
  if (divisionId && isUnavailableError(division.error)) {
    return (
      <DetailUnavailable
        title={t`Division not available`}
        list={{
          label: t`Go to ${areaName}`,
          link: { to: divisionArea.to },
        }}
      />
    );
  }
  return (
    <PageFrame title={title ?? (routeTitle ? i18n._(routeTitle) : areaName)}>
      {!divisionId ? (
        <EmptyState kind="no-data" title={t`No division yet`} />
      ) : (
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      )}
    </PageFrame>
  );
}
