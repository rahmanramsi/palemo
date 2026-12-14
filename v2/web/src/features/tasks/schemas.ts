// Client-side form schemas (full zod; only in the task chunks). Limits follow the contract
// (TaskUpdate, ChecklistItemCreate): title 1–200, description ≤ 10 000, checklist title 1–500.
import { z } from "zod";

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 10_000;
export const CHECKLIST_TITLE_MAX = 500;
export const CHECKLIST_MAX_ITEMS = 200;

export const taskDetailsSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX),
  description: z.string().max(DESCRIPTION_MAX),
  priority: z.enum(["low", "normal", "high", "urgent"]),
});

export const checklistTitleSchema = z.string().trim().min(1).max(CHECKLIST_TITLE_MAX);

/** Empty text → null (the API stores "no description" as null). */
export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
