import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { taskPriorityOptions } from "@/shared/display/task-priority";

export const TASK_TITLE_MAX = 200;
export const TASK_DESCRIPTION_MAX = 10_000;
export const PIC_MAX = 10;
export const REVIEWER_MAX = 5;

const isoDate = z.union([z.literal(""), z.iso.date()]);

export const taskCreateFormSchema = (requireDivision: boolean) =>
  z
    .object({
      title: z.string().trim().min(1).max(TASK_TITLE_MAX),
      description: z.string().max(TASK_DESCRIPTION_MAX),
      division_id: requireDivision ? z.string().min(1) : z.string(),
      priority: z.enum(taskPriorityOptions),
      assignees: z.custom<UserSummary[]>(() => true),
      reviewers: z.custom<UserSummary[]>(() => true),
      start_date: isoDate,
      due_date: isoDate,
    })
    .refine((v) => !v.start_date || !v.due_date || v.due_date >= v.start_date, {
      path: ["due_date"],
      params: { message: msg`Enter a due date on or after the start date` },
    });

export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
