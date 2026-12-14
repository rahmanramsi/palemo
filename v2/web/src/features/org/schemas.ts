// Client-side form schemas (full zod; only loaded with the org feature chunks). Limits follow the
// contract: name 1–200, vision ≤ 2000, mission ≤ 4000 (v2/api/openapi.yaml).
import { z } from "zod";

export const NAME_MAX = 200;
export const VISION_MAX = 2000;
export const MISSION_MAX = 4000;

export const nameSchema = z.string().trim().min(1).max(NAME_MAX);

export const nameFormSchema = z.object({ name: nameSchema });

export const divisionFormSchema = z.object({
  name: nameSchema,
  vision: z.string().max(VISION_MAX),
  mission: z.string().max(MISSION_MAX),
});

/** Empty text → null (the API stores "no vision" as null, never ""). */
export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
