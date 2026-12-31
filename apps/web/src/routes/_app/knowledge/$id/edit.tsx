import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/knowledge/$id/edit")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/knowledge/$id", params, replace: true });
  },
});
