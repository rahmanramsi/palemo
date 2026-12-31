import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { taskPriorityOptions } from "@/shared/display/task-priority";
import { endBeforeStart } from "@/shared/forms/date-order";
import type { TaskParent } from "@/shared/tasks/task-parent";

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
      part: z.custom<TaskParent>(() => true),
      priority: z.enum(taskPriorityOptions),
      assignees: z.custom<UserSummary[]>(() => true),
      reviewers: z.custom<UserSummary[]>(() => true),
      start_date: isoDate,
      due_date: isoDate,
      review_required: z.boolean(),
      frequency: z.enum(["none", "daily", "weekly", "monthly"]),
      weekdays: z.array(z.number().int().min(1).max(7)),
      month_day: z.string(),
      skip_weekends: z.boolean(),
      end_date: isoDate,
      due_offset_days: z.string(),
    })
    .refine(
      (v) => v.frequency !== "none" || !v.start_date || !v.due_date || v.due_date >= v.start_date,
      {
        path: ["due_date"],
        params: { message: msg`Enter a due date on or after the start date` },
      },
    )
    .refine((v) => v.frequency !== "weekly" || v.weekdays.length > 0, {
      path: ["weekdays"],
      params: { message: msg`Choose at least one day` },
    })
    .refine((v) => v.frequency !== "monthly" || v.month_day !== "", {
      path: ["month_day"],
      params: { message: msg`Choose a day` },
    })
    .refine((v) => v.frequency === "none" || v.start_date !== "", {
      path: ["start_date"],
      params: { message: msg`Choose a start date` },
    })
    .refine((v) => v.frequency === "none" || !v.end_date || v.end_date >= v.start_date, {
      path: ["end_date"],
      params: { message: endBeforeStart },
    });

export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
