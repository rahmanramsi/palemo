import { createFileRoute, redirect } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { optionalEnum, searchObject } from "@/shared/lib/search";

const searchSchema = searchObject({
  from: originSearchParam,
  template: optionalEnum(["blank", "sop", "guide"]),
});

export const Route = createFileRoute("/_editor/knowledge/$id/edit")({
  validateSearch: searchSchema,
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/knowledge/$id", params, search, replace: true });
  },
});
