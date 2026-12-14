// "New task" form schema (full zod; only in the lazy dialog chunk). Limits per TaskCreate.
import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { taskPriorityOptions } from "@/shared/display/task-priority";

export const TASK_TITLE_MAX = 200;
export const TASK_DESCRIPTION_MAX = 10_000;

const isoDate = z.union([z.literal(""), z.iso.date()]);

/**
 * `requireDivision`: a standalone task with no default division must pick one. Checked in the form
 * schema (not a field validator): TanStack Form stops at invalid field validators before it runs the
 * form schema, so the Title error would not appear on the first submit (F-8).
 */
export const taskCreateFormSchema = (requireDivision: boolean) =>
  z
    .object({
      title: z.string().trim().min(1).max(TASK_TITLE_MAX),
      description: z.string().max(TASK_DESCRIPTION_MAX),
      // Standalone only; "" = the dialog's default division.
      division_id: requireDivision ? z.string().min(1) : z.string(),
      priority: z.enum(taskPriorityOptions),
      // Picker value (sent as `assignee_id: user.id`); optional, nothing to validate here.
      assignee: z.custom<UserSummary | null>(() => true),
      start_date: isoDate,
      due_date: isoDate,
    })
    .refine((v) => !v.start_date || !v.due_date || v.due_date >= v.start_date, {
      path: ["due_date"],
      params: { message: msg`Enter a due date on or after the start date` },
    });

/** Empty text → null (the API stores "none" as null, never ""). */
export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
