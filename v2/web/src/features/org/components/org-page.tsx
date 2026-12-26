import { getRouteApi } from "@tanstack/react-router";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { DivisionsSection } from "@/features/org/components/divisions-section";
import { useDivisionsList } from "@/features/org/queries";
import { useCanManageOrg, useCanViewAllDivisions } from "@/features/org/use-can-manage-org";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/org/");

export function OrgPage() {
  const canManage = useCanManageOrg();
  const canView = useCanViewAllDivisions() || canManage;
  const search = routeApi.useSearch();
  useRememberListSearch();
  const divisions = useDivisionsList(search, canView);

  if (!canView) return <Forbidden embedded />;
  if (isForbiddenError(divisions.error))
    return <Forbidden embedded requestId={divisions.error.requestId} />;

  return (
    <DivisionsSection
      query={divisions}
      q={search.q}
      archived={search.archived === true}
      canManage={canManage}
    />
  );
}
