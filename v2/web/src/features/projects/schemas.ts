import { msg } from "@lingui/core/macro";
import { z } from "zod";

import { todayInZone } from "@/shared/lib/org-date";

export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 4000;
export const TYPE_MAX = 64;
export const TASK_TITLE_MAX = 200;
export const PEOPLE_MAX = 200;

const isoDate = z.iso.date();

const dateRange = <T extends { start_date: string; finish_date: string }>(v: T) =>
  !v.start_date || !v.finish_date || v.finish_date >= v.start_date;
const dateRangeMessage = {
  path: ["finish_date"],
  params: { message: msg`Enter an end date on or after the start date` },
};

export const projectFieldsSchema = z
  .object({
    name: z.string().trim().min(1).max(NAME_MAX),
    description: z.string().max(DESCRIPTION_MAX),
    project_type: z.string().max(TYPE_MAX),
    start_date: isoDate,
    finish_date: isoDate,
    review_required: z.boolean(),
  })
  .refine(dateRange, dateRangeMessage);

export const projectCreateFormSchema = z
  .object({
    division_id: z.string().min(1),
    template_id: z.string(),
    name: z.string().trim().min(1).max(NAME_MAX),
    description: z.string().max(DESCRIPTION_MAX),
    project_type: z.string().max(TYPE_MAX),
    start_date: isoDate,
    finish_date: isoDate,
    review_required: z.boolean(),
  })
  .refine(dateRange, dateRangeMessage);

export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export { addDays } from "@/shared/lib/org-date";

export function todayIso(): string {
  return todayInZone();
}
