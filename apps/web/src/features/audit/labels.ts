import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { AuditEntityType } from "@/api/generated/model/auditEntityType";

export const entityTypeLabels = {
  division: msg`Division`,
  knowledge_item: msg`Knowledge`,
  kpi: msg`KPI`,
  objective: msg`Objective`,
  personal_score: msg`Final score`,
  project: msg`Project`,
  project_template: msg`Project template`,
  recurring_series: msg`Recurring series`,
  review: msg`Review`,
  task: msg`Task`,
  task_comment: msg`Comment`,
  team: msg`Team`,
  tenant: msg`Organization`,
  time_entry: msg`Time entry`,
  user: msg`User`,
} satisfies Record<AuditEntityType, MessageDescriptor>;

const legacyEntityTypeLabels: Record<string, MessageDescriptor> = {
  checklist_item: msg`Checklist item`,
};

export const knownEntityTypes = Object.keys(entityTypeLabels) as AuditEntityType[];

export function normalizeEntityType(value: string): string {
  return value === "knowledge" ? "knowledge_item" : value;
}

export function isKnownEntityType(value: string): value is AuditEntityType {
  return Object.hasOwn(entityTypeLabels, value);
}

export function entityTypeLabel(
  i18n: { _: (d: MessageDescriptor) => string },
  value: string,
): string {
  const type = normalizeEntityType(value);
  if (isKnownEntityType(type)) return i18n._(entityTypeLabels[type]);
  const legacy = legacyEntityTypeLabels[type];
  return legacy ? i18n._(legacy) : value;
}

const actionLabels: Record<string, MessageDescriptor> = {
  "checklist_item.create": msg`Checklist item added`,
  "checklist_item.update": msg`Checklist item changed`,
  "checklist_item.delete": msg`Checklist item deleted`,
  "division.create": msg`Division created`,
  "division.update": msg`Division changed`,
  "division.archive": msg`Division archived`,
  "division.unarchive": msg`Division restored`,
  "division.set_supervisors": msg`Division supervisors changed`,
  "division.member_add": msg`Division member added`,
  "division.member_role": msg`Division member role changed`,
  "division.member_remove": msg`Division member removed`,
  "division.member_release": msg`Division member released from work`,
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
  "knowledge_item.restore_document_version": msg`Knowledge document version restored`,
  "knowledge_item.autosave_document": msg`Knowledge document autosaved`,
  "knowledge_item.create_document_version": msg`Knowledge document version saved`,
  "knowledge_item.import_document": msg`Word file imported`,
  "knowledge_item.add_document_media": msg`Picture added to a knowledge document`,
  "knowledge_item.add_comment": msg`Knowledge comment added`,
  "knowledge_item.reply_comment": msg`Knowledge comment answered`,
  "knowledge_item.edit_comment": msg`Knowledge comment changed`,
  "knowledge_item.resolve_comment": msg`Knowledge comment resolved`,
  "knowledge_item.reopen_comment": msg`Knowledge comment reopened`,
  "knowledge_item.delete_comment": msg`Knowledge comment deleted`,
  "knowledge_item.discard_empty_draft": msg`Empty draft discarded`,
  "knowledge_link.create": msg`Knowledge linked`,
  "knowledge_link.delete": msg`Knowledge unlinked`,
  "kpi.create": msg`KPI added`,
  "kpi.update": msg`KPI changed`,
  "kpi.delete": msg`KPI deleted`,
  "kpi.checkin_upsert": msg`Actual saved`,
  "kpi.checkin_update": msg`Actual changed`,
  "kpi.checkin_delete": msg`Actual deleted`,
  "kpi.checkin_evidence_add": msg`Actual evidence added`,
  "kpi.checkin_evidence_remove": msg`Actual evidence removed`,
  "kpi.checkin_feedback_add": msg`Actual feedback given`,
  "label.create": msg`Label created`,
  "label.update": msg`Label changed`,
  "label.delete": msg`Label deleted`,
  "objective.create": msg`Objective created`,
  "objective.update": msg`Objective changed`,
  "objective.delete": msg`Objective deleted`,
  "objective.set_kpi_weights": msg`KPI weights changed`,
  "objective.set_people": msg`Objective people changed`,
  "personal_score.check": msg`Person marked as checked`,
  "personal_score.set": msg`Final score set`,
  "personal_score.unlock": msg`Final score unlocked`,
  "project.create": msg`Project created`,
  "project.update": msg`Project changed`,
  "project.delete": msg`Project deleted`,
  "project.board_columns": msg`Board columns changed`,
  "project.set_people": msg`Project people changed`,
  "project_template.create": msg`Project template created`,
  "project_template.update": msg`Project template changed`,
  "project_template.delete": msg`Project template deleted`,
  "review.submit": msg`Submitted for review`,
  "review.decide": msg`Review decided`,
  "review.reroute": msg`Reviewers changed`,
  "review.update_notes": msg`Review note changed`,
  "review.withdraw": msg`Review withdrawn`,
  "review.undo_decision": msg`Review decision undone`,
  "recurring_series.create": msg`Recurring series created`,
  "recurring_series.update": msg`Recurring series changed`,
  "recurring_series.end": msg`Recurring series stopped`,
  "task.create": msg`Task created`,
  "task.update": msg`Task changed`,
  "task.delete": msg`Task deleted`,
  "task.restore": msg`Task deletion undone`,
  "task.archive": msg`Task archived`,
  "task.unarchive": msg`Task restored`,
  "task.column": msg`Task board column changed`,
  "task.labels": msg`Task labels changed`,
  "task.move": msg`Task moved`,
  "task.parent": msg`Parent task changed`,
  "task.reorder": msg`Task reordered`,
  "task.submit": msg`Task submitted`,
  "task.review_decision": msg`Review decision applied to task`,
  "task.undo_review_decision": msg`Task returned to review`,
  "task.follower_add": msg`Follower added`,
  "task.follower_remove": msg`Follower removed`,
  "task_attachment.create": msg`Attachment added`,
  "task_attachment.delete": msg`Attachment deleted`,
  "task_comment.create": msg`Comment added`,
  "task_comment.update": msg`Comment edited`,
  "task_comment.delete": msg`Comment deleted`,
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
  "user.ecopa_created": msg`User added through Ecopa`,
  "user.ecopa_bootstrap_admin": msg`Admin role given through Ecopa`,
  "user.ecopa_updated": msg`User changed through Ecopa`,
  "user.ecopa_enabled": msg`Account enabled through Ecopa`,
  "user.ecopa_disabled": msg`Account disabled through Ecopa`,
  "user.ecopa_deleted": msg`Account deleted through Ecopa`,
  "user.ecopa_access_granted": msg`Access given through Ecopa`,
  "user.ecopa_access_restored": msg`Access restored through Ecopa`,
  "user.ecopa_access_revoked": msg`Access removed through Ecopa`,
  "user.access_revoked_by_reconcile": msg`Access removed during Ecopa account sync`,
  "user.access_restored_by_reconcile": msg`Access restored during Ecopa account sync`,
  "user.logout_all": msg`Signed out on all devices`,
  "user.sessions_revoked": msg`Sessions ended`,
  "user.preferences_updated": msg`Preferences changed`,
  "session.revoked_by_idp": msg`Session ended by Ecopa`,
};

export function actionLabel(i18n: { _: (d: MessageDescriptor) => string }, action: string): string {
  const label = Object.hasOwn(actionLabels, action) ? actionLabels[action] : undefined;
  return label ? i18n._(label) : action;
}

export function entityNameOf(event: {
  entity_type: string;
  entity_id?: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  entity_name?: string | null | undefined;
  refs?: Record<string, { name: string }> | undefined;
}): string | undefined {
  const userNameIsPersonalData = event.entity_type === "user";
  if (userNameIsPersonalData) return undefined;
  if (event.entity_name?.trim()) return event.entity_name;
  const current = event.entity_id ? event.refs?.[event.entity_id]?.name : undefined;
  if (current?.trim()) return current;
  for (const fields of [event.after, event.before]) {
    for (const key of ["name", "title"]) {
      const value = fields?.[key];
      if (typeof value === "string" && value.trim()) return value;
    }
  }
  return undefined;
}
