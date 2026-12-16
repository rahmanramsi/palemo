import { z } from "zod";

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 10_000;
export const CHECKLIST_TITLE_MAX = 500;
export const CHECKLIST_MAX_ITEMS = 200;

export const taskDetailsSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX),
  description: z.string().max(DESCRIPTION_MAX),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  review_required: z.boolean(),
});

export const checklistTitleSchema = z.string().trim().min(1).max(CHECKLIST_TITLE_MAX);

export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
