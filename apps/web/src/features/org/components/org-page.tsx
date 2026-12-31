import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { DivisionsSection } from "@/features/org/components/divisions-section";
import { useDivisionsList } from "@/features/org/queries";
import type { DivisionListSearch } from "@/features/org/search";
import { useCanManageOrg, useCanViewAllDivisions } from "@/features/org/use-can-manage-org";
import { useRememberListSearch } from "@/shared/lib/list-memory";

export type DivisionListPlace = "console" | "strategy";

export function OrgPage({
  search,
  place,
}: {
  search: DivisionListSearch;
  place: DivisionListPlace;
}) {
  const mayManage = useCanManageOrg();
  const mayView = useCanViewAllDivisions() || mayManage;
  const canManage = place === "console" && mayManage;
  const shown = mayManage ? search : { ...search, archived: undefined };
  const canView = place === "console" ? canManage : mayView;
  useRememberListSearch();
  const divisions = useDivisionsList(shown, canView);

  if (!canView) return <Forbidden embedded />;
  if (isForbiddenError(divisions.error))
    return <Forbidden embedded requestId={divisions.error.requestId} />;

  return (
    <DivisionsSection
      query={divisions}
      q={search.q}
      archived={shown.archived === true}
      seesArchived={mayManage}
      canManage={canManage}
      place={place}
    />
  );
}
