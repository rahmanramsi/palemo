import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/org/divisions/$divisionId/edit")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/division",
      search: { division: params.divisionId, rename: "division" },
      replace: true,
    });
  },
});
