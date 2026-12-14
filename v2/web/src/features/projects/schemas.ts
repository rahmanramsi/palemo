// Client-side form schemas (full zod; loaded only with the projects feature chunks). Limits follow
// the contract (v2/api/openapi.yaml ProjectCreate/ProjectUpdate/TaskCreate).
import { msg } from "@lingui/core/macro";
import { z } from "zod";

import { todayInZone } from "@/shared/lib/org-date";

export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 4000;
export const TYPE_MAX = 64;
export const TASK_TITLE_MAX = 200;
/** PeoplePut.people maxItems. */
export const PEOPLE_MAX = 200;

const isoDate = z.iso.date();

const dateRange = <T extends { start_date: string; finish_date: string }>(v: T) =>
  !v.start_date || !v.finish_date || v.finish_date >= v.start_date;
const dateRangeMessage = {
  path: ["finish_date"],
  params: { message: msg`Enter an end date on or after the start date` },
};

/** Shared by create and edit (the edit form has no division/template). */
export const projectFieldsSchema = z
  .object({
    name: z.string().trim().min(1).max(NAME_MAX),
    description: z.string().max(DESCRIPTION_MAX),
    project_type: z.string().max(TYPE_MAX),
    start_date: isoDate,
    finish_date: isoDate,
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
  })
  .refine(dateRange, dateRangeMessage);

/** Empty text → null (the API stores "none" as null, never ""). */
export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * `YYYY-MM-DD` + days (calendar arithmetic, see org-date). Used ONLY to preview template task dates
 * and to suggest an end date; the server computes the real task dates.
 */
export { addDays } from "@/shared/lib/org-date";

/** Today as `YYYY-MM-DD` in the organization time zone (`/me.tenant.timezone`). */
export function todayIso(): string {
  return todayInZone();
}
