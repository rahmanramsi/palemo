import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { AuditEntityType } from "@/api/generated/model/auditEntityType";
import { AuditPage } from "@/features/audit/components/audit-page";
import {
  type InferSearch,
  isoDate,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  uuid,
} from "@/shared/lib/search";

const title = msg`Audit log`;

const searchSchema = listSearchSchema({
  entity_type: optionalEnum(AuditEntityType),
  entity_id: uuid,
  actor_id: uuid,
  user_id: uuid,
  from: isoDate,
  to: isoDate,
  event: uuid,
});

export type AuditSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/admin/audit")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<AuditSearch>() },
  staticData: { title },
  component: AuditPage,
});
