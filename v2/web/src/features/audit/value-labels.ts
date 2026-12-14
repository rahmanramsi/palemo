// Readable labels for recorded enum values (W-15: "To do", not `todo`), shared by the audit
// event sheet and the detail pages' Activity section.
import type { MessageDescriptor } from "@lingui/core";

import { localeNames } from "@/app/i18n";
import { themeLabels } from "@/app/shell/preference-labels";
import { entityTypeLabels } from "@/features/audit/labels";
import {
  actualSourceV2Labels,
  aggregationLabels,
  directionLabels,
  frequencyLabels,
} from "@/features/objectives/labels";
import { projectStatusLabels } from "@/features/projects/labels";
import { decisionLabels, reviewLabels, scopeLabels } from "@/features/reviews/labels";
import { statusLabels as userStatusLabels } from "@/features/users/labels";
import { riskLabels } from "@/shared/display/status-badge";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { taskStatusLabels } from "@/shared/display/task-status";

/**
 * Readable label for a known enum value (W-15: "To do", not `todo`), by entity type and field.
 * Unknown values stay as recorded.
 */
// Language names in their own language (as in the language picker), never translated: a
// descriptor without a catalog entry renders its message as is.
const localeLabels: Record<string, MessageDescriptor> = Object.fromEntries(
  Object.entries(localeNames).map(([code, name]) => [code, { id: name, message: name }]),
);

export function enumLabels(
  entityType: string,
  key: string,
): Record<string, MessageDescriptor> | undefined {
  if (key === "risk") return riskLabels;
  if (key === "priority") return taskPriorityLabels;
  // Personal preferences (user.preferences_updated): readable values, not `id` / `dark`.
  if (key === "theme") return themeLabels;
  if (key === "locale") return localeLabels;
  if (key === "reviewer_pool") return scopeLabels;
  if (key === "direction") return directionLabels;
  if (key === "decision") return decisionLabels;
  if (key === "frequency") return frequencyLabels;
  if (key === "aggregation") return aggregationLabels;
  // Knowledge links (`knowledge_link.*`): the type of record the knowledge is linked to.
  if (key === "target_type") return entityTypeLabels;
  if (key === "actual_source" && entityType === "kpi") return actualSourceV2Labels;
  if (key !== "status") return undefined;
  switch (entityType) {
    case "task":
      return taskStatusLabels;
    case "project":
      return projectStatusLabels;
    case "user":
      return userStatusLabels;
    case "review":
      return reviewLabels;
    default:
      return undefined;
  }
}
