import type { I18n, MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { ActivityChange } from "@/api/generated/model/activityChange";
import type { ActivityEntry } from "@/api/generated/model/activityEntry";
import { auditFieldLabels } from "@/features/audit/field-labels";
import { actionLabel } from "@/features/audit/labels";

const plainActions: Record<string, MessageDescriptor> = {
  "task.create": msg`created the task`,
  "task.delete": msg`deleted the task`,
  "task.archive": msg`archived the task`,
  "task.unarchive": msg`restored the task from the archive`,
  "task.column": msg`moved the task to another column`,
  "task.labels": msg`changed the labels`,
  "task.follower_add": msg`added a follower`,
  "task.follower_remove": msg`removed a follower`,
  "task_attachment.create": msg`attached a file`,
  "task_attachment.delete": msg`deleted an attachment`,
  "task_comment.create": msg`added a comment`,
  "task_comment.update": msg`edited a comment`,
  "task_comment.delete": msg`deleted a comment`,
  "review.submit": msg`submitted the task for review`,
  "review.withdraw": msg`withdrew the review`,
  "review.reroute": msg`changed the reviewers`,
  "review.update_notes": msg`changed the review note`,
};

const decisions: Record<string, MessageDescriptor> = {
  approve: msg`approved the task`,
  request_revision: msg`requested a revision`,
  reject: msg`rejected the task`,
};

const followsStatus = new Set(["completed", "completed_at", "status_changed_by"]);

export type ValueText = (change: ActivityChange) => { before: string; after: string } | null;

function inSentence(label: string): string {
  return /^\p{Lu}\p{Ll}/u.test(label)
    ? label.charAt(0).toLocaleLowerCase() + label.slice(1)
    : label;
}

function changedFields(entry: ActivityEntry): string[] {
  const { fields } = entry;
  const people = entry.changes.find((c) => c.field === "assignee_ids");
  const onePerson = [people?.before, people?.after].every(
    (ids) => !Array.isArray(ids) || ids.length <= 1,
  );
  return fields.filter((field) => {
    if (fields.includes("status") && followsStatus.has(field)) return false;
    if (field === "assignee_ids" && fields.includes("assignee_id")) return !onePerson;
    return true;
  });
}

export type ActivitySentence = { text: string; complete: boolean };

export function activitySentence(
  i18n: I18n,
  entry: ActivityEntry,
  valueText: ValueText,
): ActivitySentence {
  const plain = plainActions[entry.action];
  if (plain) return { text: i18n._(plain), complete: true };
  if (entry.action === "review.decide") {
    const decision = entry.changes.find((c) => c.field === "decision")?.after;
    const text = typeof decision === "string" ? decisions[decision] : undefined;
    return { text: i18n._(text ?? msg`decided the review`), complete: true };
  }
  const fields = changedFields(entry);
  const labelOf = (field: string) => {
    const label = auditFieldLabels[field === "assignee_id" ? "assignee_ids" : field];
    return label ? inSentence(i18n._(label)) : null;
  };
  const labels = [...new Set(fields.map(labelOf))];
  const [field] = fields;
  const [name] = labels;
  if (field === undefined || !name || labels.includes(null)) {
    return {
      text: inSentence(actionLabel(i18n, entry.action)),
      complete: field === undefined,
    };
  }
  if (fields.length > 1) {
    const names = labels.join(", ");
    return { text: i18n._(msg`changed ${names}`), complete: false };
  }
  const change = entry.changes.find((c) => c.field === field);
  const values = change ? valueText(change) : null;
  if (!change || !values) return { text: i18n._(msg`changed ${name}`), complete: true };
  const { before, after } = values;
  if (field === "status") {
    return { text: i18n._(msg`moved the task from ${before} to ${after}`), complete: true };
  }
  if (change.before === null) return { text: i18n._(msg`set ${name} to ${after}`), complete: true };
  if (change.after === null) {
    return { text: i18n._(msg`removed ${name} ${before}`), complete: true };
  }
  return { text: i18n._(msg`changed ${name} from ${before} to ${after}`), complete: true };
}
