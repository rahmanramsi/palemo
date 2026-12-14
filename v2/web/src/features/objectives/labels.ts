import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { KpiActualSource } from "@/api/generated/model/kpiActualSource";
import type { KpiActualSourceV2 } from "@/api/generated/model/kpiActualSourceV2";
import type { KpiAggregation } from "@/api/generated/model/kpiAggregation";
import type { KpiDirection } from "@/api/generated/model/kpiDirection";
import type { KpiFrequency } from "@/api/generated/model/kpiFrequency";
import type { PeopleRole } from "@/api/generated/model/peopleRole";

export const actualSourceLabels: Record<KpiActualSource, MessageDescriptor> = {
  manual: msg`Manual`,
  tasks_done: msg`Automatic: tasks done`,
  tasks_done_percent: msg`Automatic: % of tasks done`,
};

export const actualSourceDescriptions: Record<KpiActualSource, MessageDescriptor> = {
  manual: msg`From outside Palemo`,
  tasks_done: msg`Calculated from tasks · View only`,
  tasks_done_percent: msg`Calculated from tasks · View only`,
};

export const directionLabels: Record<KpiDirection, MessageDescriptor> = {
  higher_is_better: msg`Higher is better`,
  lower_is_better: msg`Lower is better`,
};

export const directionDescriptions: Record<KpiDirection, MessageDescriptor> = {
  higher_is_better: msg`For example sales, output or satisfaction`,
  lower_is_better: msg`For example costs, complaints or defects`,
};

export const peopleRoleLabels: Record<PeopleRole, MessageDescriptor> = {
  member: msg`Member`,
  reviewer: msg`Reviewer`,
};

// Package 5 (contract-web.md §E). Shared by B (form, detail), C (lists) and D (activity/audit
// values); owner B. Use `actualSourceV2Labels` with `Kpi.actual_source_v2` (never the legacy
// `actual_source`, which reports check-in KPIs as manual).
export const actualSourceV2Labels: Record<KpiActualSourceV2, MessageDescriptor> = {
  ...actualSourceLabels,
  checkins: msg`Check-ins`,
};

export const actualSourceV2Descriptions: Record<KpiActualSourceV2, MessageDescriptor> = {
  ...actualSourceDescriptions,
  checkins: msg`One value per period from the person in charge`,
};

export const frequencyLabels: Record<KpiFrequency, MessageDescriptor> = {
  monthly: msg`Monthly`,
  quarterly: msg`Quarterly`,
  yearly: msg`Yearly`,
};

export const aggregationLabels: Record<KpiAggregation, MessageDescriptor> = {
  sum: msg`Total`,
  average: msg`Average`,
  latest: msg`Latest`,
};

/** What each aggregation does with the period values (R1, R10; form help). */
export const aggregationDescriptions: Record<KpiAggregation, MessageDescriptor> = {
  sum: msg`Sum of all periods, for example sales or units`,
  average: msg`Average of the periods, for example percentages or scores`,
  latest: msg`Value of the latest period, for example a headcount or balance`,
};

/** Label of `Kpi.monitoring` (R3, "Dipantau"). */
export const monitoringLabel = msg`Monitoring`;
