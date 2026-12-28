import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { TeamsSection } from "@/features/org/components/teams-section";
import { useDivision, usePrefetchDivisionTeams } from "@/features/org/queries";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailFallback } from "@/shared/detail/detail-states";

const routeApi = getRouteApi("/_app/org/divisions/$divisionId/");

function DivisionView({
  division,
  divisionId,
}: {
  division: Division | undefined;
  divisionId: string;
}) {
  const canManageOrg = useCanManageOrg();
  const { year } = routeApi.useSearch();
  const canManage = division?.permissions.can_manage_teams === true;
  return (
    <DivisionFrame division={division} divisionId={divisionId} section="teams" year={year}>
      <TeamsSection
        divisionId={divisionId}
        canManage={canManage}
        reserveActions={!division && canManageOrg}
      />
    </DivisionFrame>
  );
}

export function DivisionPage() {
  const { t } = useLingui();
  const { divisionId } = routeApi.useParams();
  const validId = isRecordId(divisionId);
  const query = useDivision(divisionId);
  usePrefetchDivisionTeams(divisionId, routeApi.useSearch());
  if (query.data || (validId && query.isPending))
    return <DivisionView division={query.data} divisionId={divisionId} />;
  return (
    <DetailFallback
      query={query}
      validId={validId}
      objectName={t`Division`}
      errorTitle={t`Division couldn’t be loaded`}
      unavailable={{
        title: t`Division not available`,
        list: { label: t`Go to Organization`, link: { to: "/org" } },
      }}
    />
  );
}
