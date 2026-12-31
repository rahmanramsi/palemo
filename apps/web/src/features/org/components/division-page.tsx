import { useLingui } from "@lingui/react/macro";

import type { Division } from "@/api/generated/model/division";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { TeamsSection } from "@/features/org/components/teams-section";
import { useDivision, usePrefetchDivisionTeams } from "@/features/org/queries";
import type { DivisionTeamsSearch } from "@/features/org/search";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailFallback } from "@/shared/detail/detail-states";

function DivisionView({
  division,
  divisionId,
  search,
}: {
  division: Division | undefined;
  divisionId: string;
  search: DivisionTeamsSearch;
}) {
  const canManageOrg = useCanManageOrg();
  const canManage = division?.permissions.can_manage_teams === true;
  return (
    <DivisionFrame division={division} divisionId={divisionId} year={search.year}>
      <TeamsSection
        divisionId={divisionId}
        search={search}
        canManage={canManage}
        reserveActions={!division && canManageOrg}
      />
    </DivisionFrame>
  );
}

export function DivisionPage({
  divisionId,
  search,
}: {
  divisionId: string;
  search: DivisionTeamsSearch;
}) {
  const { t } = useLingui();
  const validId = isRecordId(divisionId);
  const query = useDivision(divisionId);
  usePrefetchDivisionTeams(divisionId, search);
  if (query.data || (validId && query.isPending))
    return <DivisionView division={query.data} divisionId={divisionId} search={search} />;
  return (
    <DetailFallback
      query={query}
      validId={validId}
      objectName={t`Division`}
      errorTitle={t`Division couldn’t be loaded`}
      unavailable={{
        title: t`Division not available`,
        list: { label: t`Go to Divisions`, link: { to: "/divisions" } },
      }}
    />
  );
}
