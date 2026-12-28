import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { InboxPage } from "@/features/collaboration/components/inbox-page";
import { type InferSearch, optionalEnum, searchObject } from "@/shared/lib/search";

const title = msg`Inbox`;

const searchSchema = searchObject({
  filter: optionalEnum(["unread"]),
});

export type InboxSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/inbox")({
  validateSearch: searchSchema,
  staticData: { title },
  component: InboxPage,
});
