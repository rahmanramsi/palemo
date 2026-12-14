// Labels for the contract enum `AuditEntityType` (every value has one; the `satisfies` below fails
// the typecheck when the enum gains a value). Events recorded before the enum keep the legacy type
// `knowledge`; they still appear in the unfiltered list, so it gets the same label.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { AuditEntityType } from "@/api/generated/model/auditEntityType";

export const entityTypeLabels = {
  checklist_item: msg`Checklist item`,
  division: msg`Division`,
  knowledge_item: msg`Knowledge`,
  kpi: msg`KPI`,
  objective: msg`Objective`,
  project: msg`Project`,
  project_template: msg`Project template`,
  review: msg`Review`,
  task: msg`Task`,
  team: msg`Team`,
  tenant: msg`Organization`,
  time_entry: msg`Time entry`,
  user: msg`User`,
} satisfies Record<AuditEntityType, MessageDescriptor>;

export const knownEntityTypes = Object.keys(entityTypeLabels) as AuditEntityType[];

/** Pre-enum knowledge events (`knowledge`, `knowledge.*`) are the same entity as `knowledge_item`. */
export function normalizeEntityType(value: string): string {
  return value === "knowledge" ? "knowledge_item" : value;
}

export function isKnownEntityType(value: string): value is AuditEntityType {
  return Object.hasOwn(entityTypeLabels, value);
}

/** Label for a recorded type; an unexpected value (newer server) is shown raw. */
export function entityTypeLabel(
  i18n: { _: (d: MessageDescriptor) => string },
  value: string,
): string {
  const type = normalizeEntityType(value);
  return isKnownEntityType(type) ? i18n._(entityTypeLabels[type]) : value;
}

/**
 * Readable labels for the recorded action codes (`task.update`). The code itself stays visible as
 * secondary text and in the detail sheet; an unknown code (newer server) is shown raw.
 */
const actionLabels: Record<string, MessageDescriptor> = {
  "checklist_item.create": msg`Checklist item added`,
  "checklist_item.update": msg`Checklist item changed`,
  "checklist_item.delete": msg`Checklist item deleted`,
  "division.create": msg`Division created`,
  "division.update": msg`Division changed`,
  "division.archive": msg`Division archived`,
  "division.unarchive": msg`Division restored`,
  "division.set_supervisors": msg`Division supervisors changed`,
  "division.import_objectives": msg`Objectives imported from Excel`,
  "ecopa.pending_onboarding_invalidated": msg`Ecopa onboarding cancelled`,
  "ecopa.registration_approved": msg`Ecopa registration approved`,
  "ecopa.registration_rejected": msg`Ecopa registration rejected`,
  "knowledge.create": msg`Knowledge created`,
  "knowledge.update": msg`Knowledge changed`,
  "knowledge.delete": msg`Knowledge deleted`,
  "knowledge_item.create": msg`Knowledge created`,
  "knowledge_item.update": msg`Knowledge changed`,
  "knowledge_item.delete": msg`Knowledge deleted`,
  "knowledge_item.put_document": msg`Knowledge document saved`,
  "knowledge_link.create": msg`Knowledge linked`,
  "knowledge_link.delete": msg`Knowledge unlinked`,
  "kpi.create": msg`KPI added`,
  "kpi.update": msg`KPI changed`,
  "kpi.delete": msg`KPI deleted`,
  "kpi.checkin_upsert": msg`Check-in saved`,
  "kpi.checkin_update": msg`Check-in changed`,
  "kpi.checkin_delete": msg`Check-in deleted`,
  "objective.create": msg`Objective created`,
  "objective.update": msg`Objective changed`,
  "objective.delete": msg`Objective deleted`,
  "objective.set_kpi_weights": msg`KPI weights changed`,
  "objective.set_people": msg`Objective people changed`,
  "project.create": msg`Project created`,
  "project.update": msg`Project changed`,
  "project.delete": msg`Project deleted`,
  "project.set_people": msg`Project people changed`,
  "project_template.create": msg`Project template created`,
  "project_template.update": msg`Project template changed`,
  "project_template.delete": msg`Project template deleted`,
  "review.submit": msg`Submitted for review`,
  "review.decide": msg`Review decided`,
  "task.create": msg`Task created`,
  "task.update": msg`Task changed`,
  "task.delete": msg`Task deleted`,
  "task.submit": msg`Task submitted`,
  "task.review_decision": msg`Review decision applied to task`,
  "team.create": msg`Team created`,
  "team.update": msg`Team changed`,
  "team.set_members": msg`Team members changed`,
  "tenant.update": msg`Organization settings changed`,
  "tenant.created_via_ecopa": msg`Organization created through Ecopa`,
  "time_entry.start": msg`Timer started`,
  "time_entry.stop": msg`Timer stopped`,
  "time_entry.auto_close": msg`Timer stopped automatically`,
  "time_entry.system_stop": msg`Timer stopped by the system`,
  "user.create": msg`User added`,
  "user.update": msg`User changed`,
  "user.created_via_ecopa": msg`User added through Ecopa`,
  "user.ecopa_synced": msg`User synced from Ecopa`,
  "user.logout_all": msg`Signed out on all devices`,
  "user.sessions_revoked": msg`Sessions ended`,
  "user.preferences_updated": msg`Preferences changed`,
  "session.revoked_by_idp": msg`Session ended by Ecopa`,
};

/** Label for a recorded action code; an unknown code is returned as is. */
export function actionLabel(i18n: { _: (d: MessageDescriptor) => string }, action: string): string {
  const label = Object.hasOwn(actionLabels, action) ? actionLabels[action] : undefined;
  return label ? i18n._(label) : action;
}

/**
 * Name of the entity when the recorded change carries one (`name` / `title` on create, rename or
 * delete). Never for users: their name is personal data and the server drops it anyway.
 */
export function entityNameOf(event: {
  entity_type: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}): string | undefined {
  if (event.entity_type === "user") return undefined;
  for (const fields of [event.after, event.before]) {
    for (const key of ["name", "title"]) {
      const value = fields?.[key];
      if (typeof value === "string" && value.trim()) return value;
    }
  }
  return undefined;
}
