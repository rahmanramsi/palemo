import { msg } from "@lingui/core/macro";
import { getRouteApi } from "@tanstack/react-router";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { AddDivisionButton, DivisionsSection } from "@/features/org/components/divisions-section";
import { OrgSectionNav } from "@/features/org/components/org-section-nav";
import { useDivisionsList } from "@/features/org/queries";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { PageHeader } from "@/shared/components/page";
import { useRememberListSearch } from "@/shared/lib/list-memory";

// One object header for Organization's sibling pages (IA-36): the h1 names the area, the
// section nav names the page.
const title = msg`Organization`;
const routeApi = getRouteApi("/_app/org/");

/**
 * Organization › Divisions (J-A1): the divisions list only (IA-4, IA-35). The organization-wide
 * settings are on /org/settings (IA-33). Admin area: without `manage_organization` the page is
 * not available (IA-9, display only; the API refuses every change with 403).
 */
export function OrgPage() {
  const canManage = useCanManageOrg();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const divisions = useDivisionsList(search, canManage);

  if (!canManage) return <Forbidden embedded />;
  // The server decides access: a 403 on the page's main list shows the forbidden state.
  if (isForbiddenError(divisions.error))
    return <Forbidden embedded requestId={divisions.error.requestId} />;

  return (
    <div>
      <PageHeader title={title} actions={<AddDivisionButton />} />
      <OrgSectionNav />
      <DivisionsSection
        query={divisions}
        q={search.q}
        archived={search.archived === true}
        canManage={canManage}
      />
    </div>
  );
}
