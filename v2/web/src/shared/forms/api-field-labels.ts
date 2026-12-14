// Labels of every request-body field the web sends (F-r7-003, W-16): a server 422 that matches no
// form field (or a one-off control) still names its field, e.g. "Choose a division", never a bare
// "Choose another value". Same wording as the form labels; keep in sync when a form gains a field.
// Lazy forms only (not the entry chunk).
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

const apiFieldLabels: Record<string, MessageDescriptor> = {
  actual: msg`Actual`,
  actual_source: msg`Actual source`,
  api_token: msg`API token`,
  assignee_id: msg`Assignee`,
  audit_retention_days: msg`Audit log retention`,
  baseline: msg`Starting value`,
  body_markdown: msg`Text`,
  checklist: msg`Checklist items`,
  decision: msg`Decision`,
  description: msg`Description`,
  direction: msg`Direction`,
  division_id: msg`Division`,
  division_ids: msg`Divisions`,
  done: msg`Done`,
  due_date: msg`Due date`,
  ecopa_sub: msg`Ecopa account ID`,
  email: msg`Email`,
  finish_date: msg`End date`,
  kind: msg`Kind`,
  kpi_id: msg`KPI`,
  locale: msg`Language`,
  // Objectives: required by the API (the mission field itself is built elsewhere).
  mission_id: msg`Mission`,
  mission: msg`Mission`,
  missions: msg`Missions`,
  name: msg`Name`,
  notes: msg`Notes for the assignee`,
  offset_due_days: msg`Due day`,
  offset_start_days: msg`Start day`,
  people: msg`People`,
  pic_id: msg`Person in charge`,
  position: msg`Position`,
  priority: msg`Priority`,
  project_id: msg`Project`,
  project_type: msg`Project type`,
  role: msg`Role`,
  shares: msg`Shared with`,
  start_date: msg`Start date`,
  status: msg`Status`,
  target: msg`Target`,
  tasks: msg`Tasks`,
  team_ids: msg`Teams`,
  template_id: msg`Template`,
  theme: msg`Theme`,
  timezone: msg`Time zone`,
  title: msg`Title`,
  tone: msg`Tone`,
  unit: msg`Unit`,
  user_id: msg`Person`,
  user_ids: msg`People`,
  vision: msg`Vision`,
  weight: msg`Weight`,
  weights: msg`Weights`,
  year: msg`Year`,
};

/** One element of a list field (`user_ids[3]` not_found → "Choose another person"). */
const itemLabels: Record<string, MessageDescriptor> = {
  checklist: msg`Checklist item`,
  division_ids: msg`Division`,
  missions: msg`Mission`,
  people: msg`Person`,
  team_ids: msg`Team`,
  user_ids: msg`Person`,
  weights: msg`Weight`,
};

/** Fields whose control is a select or picker: errors read "Choose …" (W-16). */
const CHOICE_FIELDS = new Set([
  "actual_source",
  "assignee_id",
  "decision",
  "direction",
  "division_id",
  "division_ids",
  "kind",
  "kpi_id",
  "locale",
  "mission_id",
  "people",
  "pic_id",
  "priority",
  "project_id",
  "role",
  "shares",
  "status",
  "team_ids",
  "template_id",
  "theme",
  "timezone",
  "tone",
  "user_id",
  "user_ids",
]);

/** `tasks[2].checklist[0].title` → `title`; `items.0.weight` → `weight`. */
function lastSegment(path: string): string {
  const parts = path
    .replace(/\[\d+\]/gu, "")
    .split(".")
    .filter((p) => p !== "" && !/^\d+$/u.test(p));
  return parts.at(-1) ?? path;
}

/** Label of an API field path, or undefined for a field the web never sends. */
export function apiFieldLabel(
  path: string,
): { label: MessageDescriptor; choice: boolean } | undefined {
  const key = lastSegment(path);
  const item = /\[\d+\]$|\.\d+$/u.test(path) ? itemLabels[key] : undefined;
  const label = item ?? apiFieldLabels[key];
  return label ? { label, choice: CHOICE_FIELDS.has(key) } : undefined;
}
