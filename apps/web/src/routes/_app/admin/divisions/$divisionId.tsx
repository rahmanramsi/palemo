import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { DivisionSetupPage } from "@/features/org/components/division-setup-page";
import { divisionTeamsSearchSchema, type DivisionTeamsSearch } from "@/features/org/search";
import { listSearchMiddlewares } from "@/shared/lib/search";

const title = msg`Division`;

export const Route = createFileRoute("/_app/admin/divisions/$divisionId")({
  validateSearch: divisionTeamsSearchSchema,
  search: { middlewares: listSearchMiddlewares<DivisionTeamsSearch>() },
  staticData: { title },
  component: DivisionSetup,
});

function DivisionSetup() {
  const { divisionId } = Route.useParams();
  return <DivisionSetupPage divisionId={divisionId} search={Route.useSearch()} />;
}
