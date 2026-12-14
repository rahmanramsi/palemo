import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { AuditEntityType } from "@/api/generated/model/auditEntityType";
import { AuditPage } from "@/features/audit/components/audit-page";
import { isoDate, listSearchMiddlewares, listSearchSchema, uuid } from "@/shared/lib/search";

const title = msg`Audit log`;

// Filters per contract (GET /audit, admin only): entity_type (enum AuditEntityType), entity_id
// (only with entity_type), actor_id, from/to. The URL keeps calendar days ("YYYY-MM-DD", `to`
// inclusive for the user); the page converts them to RFC 3339 in the organization time zone
// (`from` = start of that day, `to` = start of the next day, exclusive) with dayStartInZone().
// Invalid combinations (entity_id without entity_type, from > to, > 366 days) stay in the URL;
// the page explains them inline and skips the request (features/audit/schemas.ts).
const searchSchema = listSearchSchema({
  entity_type: z.catch(z.optional(z.enum(AuditEntityType)), undefined),
  entity_id: uuid,
  actor_id: uuid,
  from: isoDate,
  to: isoDate,
  // Row detail sheet (useOverlayParam("event")): the audit event id (GET /audit/{event_id} when
  // the event is not on the current page, so a shared deep link always opens).
  event: uuid,
});

export type AuditSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/audit")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<AuditSearch>() },
  staticData: { title },
  component: AuditPage,
});
