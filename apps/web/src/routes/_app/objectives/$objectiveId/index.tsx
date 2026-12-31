import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { ObjectivePage } from "@/features/objectives/components/objective-page";
import { type InferSearch, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Objective`;

const searchSchema = searchObject({
  activity: optionalEnum(["open", "division"]),
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  risk: optionalEnum(["late"]),
  from: originSearchParam,
  edit: optionalEnum(["objective"]),
  people: optionalEnum(["edit"]),
  kpis: optionalEnum(["all"]),
  kpi: uuid,
  checkin: optionalEnum(["new"]),
});

export const Route = createFileRoute("/_app/objectives/$objectiveId/")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  staticData: { title },
  component: ObjectivePage,
});
