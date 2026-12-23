import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

const apiFieldLabels: Record<string, MessageDescriptor> = {
  actual: msg`Actual`,
  actual_source: msg`Actual source`,
  api_token: msg`API token`,
  assignee_id: msg`PIC`,
  assignee_ids: msg`PIC`,
  audit_retention_days: msg`Audit log retention`,
  baseline: msg`Starting value`,
  body_markdown: msg`Text`,
  decision: msg`Decision`,
  description: msg`Description`,
  direction: msg`Direction`,
  division_id: msg`Division`,
  division_ids: msg`Divisions`,
  done: msg`Done`,
  due_date: msg`Due date`,
  due_offset_days: msg`Due`,
  ecopa_sub: msg`Ecopa account ID`,
  email: msg`Email`,
  end_date: msg`Ends`,
  finish_date: msg`End date`,
  frequency: msg`Repeat`,
  kind: msg`Kind`,
  kpi_id: msg`KPI`,
  locale: msg`Language`,
  mission: msg`Mission`,
  mission_id: msg`Mission`,
  missions: msg`Missions`,
  month_day: msg`Day of month`,
  name: msg`Name`,
  notes: msg`Notes for the PIC`,
  people: msg`People`,
  pic_id: msg`Person in charge`,
  pic_ids: msg`Person in charge`,
  position: msg`Position`,
  priority: msg`Priority`,
  project_id: msg`Project`,
  review_required: msg`Requires review`,
  reviewer_ids: msg`Reviewer`,
  role: msg`Role`,
  shares: msg`Shared with`,
  skip_weekends: msg`Skip Saturday and Sunday`,
  start_date: msg`Start date`,
  status: msg`Status`,
  target: msg`Target`,
  tasks: msg`Tasks`,
  team_ids: msg`Teams`,
  theme: msg`Theme`,
  timezone: msg`Time zone`,
  title: msg`Title`,
  unit: msg`Unit`,
  user_id: msg`Person`,
  user_ids: msg`People`,
  vision: msg`Vision`,
  weekdays: msg`Days`,
  weight: msg`Weight`,
  weights: msg`Weights`,
  year: msg`Year`,
};

const itemLabels: Record<string, MessageDescriptor> = {
  division_ids: msg`Division`,
  missions: msg`Mission`,
  people: msg`Person`,
  team_ids: msg`Team`,
  user_ids: msg`Person`,
  weights: msg`Weight`,
};

const CHOICE_FIELDS = new Set([
  "actual_source",
  "assignee_id",
  "assignee_ids",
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
  "pic_ids",
  "reviewer_ids",
  "priority",
  "project_id",
  "role",
  "shares",
  "status",
  "team_ids",
  "theme",
  "timezone",
  "user_id",
  "user_ids",
]);

function lastSegment(path: string): string {
  const parts = path
    .replace(/\[\d+\]/gu, "")
    .split(".")
    .filter((p) => p !== "" && !/^\d+$/u.test(p));
  return parts.at(-1) ?? path;
}

export function apiFieldLabel(
  path: string,
): { label: MessageDescriptor; choice: boolean } | undefined {
  const key = lastSegment(path);
  const item = /\[\d+\]$|\.\d+$/u.test(path) ? itemLabels[key] : undefined;
  const label = item ?? apiFieldLabels[key];
  return label ? { label, choice: CHOICE_FIELDS.has(key) } : undefined;
}
