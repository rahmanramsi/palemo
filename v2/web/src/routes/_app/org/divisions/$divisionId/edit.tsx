import { createFileRoute, redirect } from "@tanstack/react-router";

// Renaming is a one-field dialog on the division's pages now (`?rename=division`, F-r3-017, D-7).
// This URL stays for old links and bookmarks and opens that dialog on the first sibling page,
// Objectives (F-r4-020).
export const Route = createFileRoute("/_app/org/divisions/$divisionId/edit")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/division",
      search: { division: params.divisionId, rename: "division" },
      replace: true,
    });
  },
});
