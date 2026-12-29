import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { partOfAccess, taskFieldAccess, taskParentOf } from "@/features/tasks/edit-model";

export const optionalProperties = [
  "labels",
  "start_date",
  "priority",
  "reviewers",
  "part_of",
] as const;
export type OptionalProperty = (typeof optionalProperties)[number];

type PropertyTask = Parameters<typeof taskFieldAccess>[0] &
  Parameters<typeof taskParentOf>[0] &
  Pick<
    TaskDetail,
    "labels" | "start_date" | "priority" | "review_required" | "reviewer_source" | "parent_task_id"
  >;

export function hasProperty(task: PropertyTask, property: OptionalProperty): boolean {
  switch (property) {
    case "labels":
      return task.labels.length > 0;
    case "start_date":
      return task.start_date !== null;
    case "priority":
      return task.priority !== "normal";
    case "reviewers":
      return task.review_required || task.status === "review" || task.reviewer_source === "task";
    case "part_of":
      return taskParentOf(task).kind !== "standalone";
  }
}

function canAddProperty(task: PropertyTask, property: OptionalProperty): boolean {
  switch (property) {
    case "labels":
      return task.permissions?.can_label === true;
    case "reviewers":
      return taskFieldAccess(task).reviewers;
    case "part_of":
      return partOfAccess(task).open;
    case "start_date":
    case "priority":
      return taskFieldAccess(task).fields;
  }
}

export function addableProperties(task: PropertyTask): OptionalProperty[] {
  return optionalProperties.filter((p) => !hasProperty(task, p) && canAddProperty(task, p));
}
