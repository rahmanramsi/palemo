// Template builder form (full zod; loaded only with the builder chunk). Limits follow the contract
// (v2/api/openapi.yaml ProjectTemplateCreate / ProjectTemplateTaskInput). Field names match the
// request body, including indexes (`tasks[2].title`, `tasks[0].checklist[3]`), so 422 `errors[]`
// land on the right row.
import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { ProjectTemplateCreate } from "@/api/generated/model/projectTemplateCreate";
import type { ProjectTemplateDetail } from "@/api/generated/model/projectTemplateDetail";
import { DESCRIPTION_MAX, NAME_MAX, TASK_TITLE_MAX, TYPE_MAX } from "@/features/projects/schemas";

export const TEMPLATE_TASKS_MAX = 100;
export const TEMPLATE_CHECKLIST_MAX = 30;
export const CHECKLIST_ITEM_MAX = 500;
export const TEMPLATE_TASK_KNOWLEDGE_MAX = 10;
export const TEMPLATE_TASK_DESCRIPTION_MAX = 10000;
export const OFFSET_MAX = 3650;

export type TemplateTaskRow = {
  /** Client-only React key (never sent). */
  key: string;
  title: string;
  description: string;
  /** Typed text; converted to an integer on submit. */
  offset_start_days: string;
  offset_due_days: string;
  checklist: string[];
  /** Linked knowledge (request `knowledge_ids`, ≤ 10, unique). */
  knowledge_ids: string[];
  /** Client-only titles of the saved links (picker chips before any search; never sent). */
  knowledge_names: Record<string, string>;
};

export type TemplateFormValues = {
  name: string;
  description: string;
  project_type: string;
  tasks: TemplateTaskRow[];
};

const offset = z
  .string()
  .trim()
  .min(1)
  .regex(/^\d+$/u)
  .refine((v) => !/^\d+$/u.test(v) || Number(v) <= OFFSET_MAX, {
    params: { message: msg`Enter a number of days from 0 to 3,650` },
  });

const taskSchema = z
  .object({
    key: z.string(),
    title: z.string().trim().min(1).max(TASK_TITLE_MAX),
    description: z.string().max(TEMPLATE_TASK_DESCRIPTION_MAX),
    offset_start_days: offset,
    offset_due_days: offset,
    checklist: z
      .array(z.string().trim().min(1).max(CHECKLIST_ITEM_MAX))
      .max(TEMPLATE_CHECKLIST_MAX),
    knowledge_ids: z.array(z.string()).max(TEMPLATE_TASK_KNOWLEDGE_MAX),
    knowledge_names: z.record(z.string(), z.string()),
  })
  .refine(
    (v) =>
      !/^\d+$/u.test(v.offset_start_days.trim()) ||
      !/^\d+$/u.test(v.offset_due_days.trim()) ||
      Number(v.offset_due_days) >= Number(v.offset_start_days),
    {
      path: ["offset_due_days"],
      params: { message: msg`Enter a due day on or after the start day` },
    },
  );

export const templateFormSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
  description: z.string().max(DESCRIPTION_MAX),
  project_type: z
    .string()
    .max(TYPE_MAX)
    .refine((v) => !/[\r\n\t]/u.test(v), {
      params: { message: msg`Remove the line breaks` },
    }),
  tasks: z.array(taskSchema).max(TEMPLATE_TASKS_MAX),
});

let rowSeq = 0;
export function emptyTaskRow(previous?: TemplateTaskRow): TemplateTaskRow {
  rowSeq += 1;
  // A new task starts where the previous one ends (a sensible sequence; the user can change it).
  const start =
    previous && /^\d+$/u.test(previous.offset_due_days) ? previous.offset_due_days : "0";
  return {
    key: `task-${rowSeq}`,
    title: "",
    description: "",
    offset_start_days: start,
    offset_due_days: start,
    checklist: [],
    knowledge_ids: [],
    knowledge_names: {},
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Form values → request body (order of `tasks` = position; checklist omitted when empty). */
export function toTemplateCreate(value: TemplateFormValues): ProjectTemplateCreate {
  return {
    name: value.name.trim(),
    description: textOrNull(value.description),
    project_type: textOrNull(value.project_type),
    tasks: value.tasks.map((task) => ({
      title: task.title.trim(),
      description: textOrNull(task.description),
      offset_start_days: Number(task.offset_start_days.trim()),
      offset_due_days: Number(task.offset_due_days.trim()),
      ...(task.checklist.length > 0 ? { checklist: task.checklist.map((c) => c.trim()) } : {}),
      // Always sent: an empty list removes the task's links on update.
      knowledge_ids: [...new Set(task.knowledge_ids)],
    })),
  };
}

/** Duration preview: the latest due offset (the server stores `duration_days`). */
export function templateDuration(tasks: readonly TemplateTaskRow[]): number {
  let max = 0;
  for (const task of tasks) {
    const due = Number(task.offset_due_days);
    if (Number.isInteger(due) && due > max) max = due;
  }
  return max;
}

/** A saved template → form values for the edit route (offsets as text, checklist copied). */
export function templateToFormValues(template: ProjectTemplateDetail): TemplateFormValues {
  return {
    name: template.name,
    description: template.description ?? "",
    project_type: template.project_type ?? "",
    tasks: template.tasks.map((task) => {
      rowSeq += 1;
      return {
        key: `task-${rowSeq}`,
        title: task.title,
        description: task.description ?? "",
        offset_start_days: String(task.offset_start_days),
        offset_due_days: String(task.offset_due_days),
        checklist: [...task.checklist],
        knowledge_ids: task.knowledge.map((k) => k.id),
        knowledge_names: Object.fromEntries(task.knowledge.map((k) => [k.id, k.title])),
      };
    }),
  };
}
