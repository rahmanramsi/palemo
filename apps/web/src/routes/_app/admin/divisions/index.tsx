import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OrgPage } from "@/features/org/components/org-page";
import { divisionListSearchSchema, type DivisionListSearch } from "@/features/org/search";
import { listSearchMiddlewares } from "@/shared/lib/search";

const title = msg`Divisions`;

export const Route = createFileRoute("/_app/admin/divisions/")({
  validateSearch: divisionListSearchSchema,
  search: { middlewares: listSearchMiddlewares<DivisionListSearch>() },
  staticData: { title },
  component: DivisionList,
});

function DivisionList() {
  return <OrgPage search={Route.useSearch()} place="console" />;
}
