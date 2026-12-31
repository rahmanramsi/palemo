import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { InboxPage } from "@/features/collaboration/components/inbox-page";
import { type InferSearch, isoDate, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Notifications`;

const searchSchema = searchObject({
  tab: optionalEnum(["active", "snoozed", "archived"]),
  filter: optionalEnum(["unread"]),
  item: uuid,
  record: optionalEnum(["new", "edit"]),
  period: isoDate,
  task: optionalEnum(["new"]),
  activity: optionalEnum(["open"]),
});

export type InboxSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/inbox")({
  validateSearch: searchSchema,
  staticData: { title },
  component: InboxPage,
});
