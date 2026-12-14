// Task priority options and labels. Shared because priority is set in My work, task detail and
// the project/objective task dialogs.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { TaskPriority } from "@/api/generated/model/taskPriority";

export const taskPriorityOptions = [
  "low",
  "normal",
  "high",
  "urgent",
] as const satisfies readonly TaskPriority[];

export const taskPriorityLabels: Record<TaskPriority, MessageDescriptor> = {
  low: msg`Low`,
  normal: msg`Normal`,
  high: msg`High`,
  urgent: msg`Urgent`,
};
