// Division › Teams (J-A1): the division's setup page for admins, one of the division object's
// sibling pages (IA-36): the shared division frame (DivisionFrame on DetailPage: header, facts,
// "More": edit vision and mission / rename, sibling links, vision and mission), then teams. The
// supervisors are in the header's facts and its "Edit supervisors" action, not repeated in a card
// here (D-1, IA-36, F-r7-019). Vision and mission and the name are
// edited in the frame's dialogs on this page (`about=edit`, `rename=division`; F-r3-007, F-r3-017).
// 404/403/malformed id → "Division not available".
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { TeamsSection } from "@/features/org/components/teams-section";
import { useDivision, usePrefetchDivisionTeams } from "@/features/org/queries";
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
  // Display only (fail closed): `Division.permissions.can_manage_teams` (create, rename, members);
  // the server decides. While the division loads no management controls show.
  const canManage = division?.permissions.can_manage_teams === true;
  return (
    <DivisionFrame division={division} divisionId={divisionId} section="teams">
      <TeamsSection divisionId={divisionId} canManage={canManage} />
    </DivisionFrame>
  );
}

/** Division › Teams (J-A1): teams under the division header. */
export function DivisionPage() {
  const { t } = useLingui();
  const { divisionId } = routeApi.useParams();
  const validId = isRecordId(divisionId);
  const query = useDivision(divisionId);
  // Teams load in parallel with the division (keyed by the route param and search), not after it.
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
