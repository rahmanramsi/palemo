import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { Role } from "@/api/generated/model/role";
import type { UserStatus } from "@/api/generated/model/userStatus";

export { roleLabels } from "@/app/navigation";

/** Roles in ascending order of access (pickers and filters list them in this order). */
export const roleOptions = [
  "staff",
  "supervisor",
  "manager",
  "admin",
] as const satisfies readonly Role[];
export const statusOptions = ["active", "disabled"] as const satisfies readonly UserStatus[];

export const statusLabels: Record<UserStatus, MessageDescriptor> = {
  active: msg`Active`,
  disabled: msg`Deactivated`,
};

/**
 * Scope of each role as a label-style list (W-1, F-r4-030), shown when an admin picks a role. Per
 * api PLAN Q1–Q7: supervisors own their divisions' objectives, KPIs and reviews; managers change
 * every division; admins also manage the organization.
 */
export const roleDescriptions: Record<Role, MessageDescriptor> = {
  staff: msg`Assigned tasks, time tracking and knowledge`,
  supervisor: msg`Objectives, KPIs, projects, reviews and workload of supervised divisions`,
  manager: msg`Objectives, KPIs, projects and reviews in every division`,
  admin: msg`Everything in every division, plus organization, users and audit log`,
};

/** Letter graphemes of a word (emoji, marks-only and digits are skipped; ZWJ sequences stay whole). */
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstLetter(word: string): string {
  for (const { segment } of graphemes.segment(word)) {
    if (/^\p{L}/u.test(segment)) return segment;
  }
  return "";
}

/** Up to two initials from a display name (avatar fallback; names come from the API). */
export function initialsOf(name: string): string {
  const letters = name.trim().split(/\s+/u).map(firstLetter).filter(Boolean);
  const first = letters[0] ?? "";
  const last = letters.length > 1 ? (letters.at(-1) ?? "") : "";
  return (first + last).toLocaleUpperCase() || "?";
}
