import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin } from "@/app/navigation-origin";
import { DivisionPage } from "@/features/org/components/division-page";
import { divisionTeamsSearchSchema, type DivisionTeamsSearch } from "@/features/org/search";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import { listSearchMiddlewares } from "@/shared/lib/search";

const title = msg`Division`;

export const Route = createFileRoute("/_app/divisions/$divisionId")({
  validateSearch: divisionTeamsSearchSchema,
  search: {
    middlewares: [
      ...listSearchMiddlewares<DivisionTeamsSearch>(),
      carryChosenYear<DivisionTeamsSearch>(),
      keepNavigationOrigin<DivisionTeamsSearch>(),
    ],
  },
  staticData: { title },
  component: Teams,
});

function Teams() {
  const { divisionId } = Route.useParams();
  return <DivisionPage divisionId={divisionId} search={Route.useSearch()} />;
}
