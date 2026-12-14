// Client-side form schemas (full zod; loaded only with objective feature chunks). Limits follow the
// contract (v2/api/openapi.yaml): names 1–200, description ≤ 4000, unit ≤ 32, numbers ±1e12,
// vision ≤ 2000, missions ≤ 20 of 1–1000 characters on one line, task title 1–200.
import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { MISSION_TEXT_MAX, MISSIONS_MAX } from "@/features/objectives/missions";
import { parseDecimal } from "@/shared/forms/number-input";

export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 4000;
export const UNIT_MAX = 32;
export const VISION_MAX = 2000;
export const NUMBER_LIMIT = 1_000_000_000_000;

const name = z.string().trim().min(1).max(NAME_MAX);

export const objectiveFormSchema = z.object({
  // Explicit message (W-25, F-after-046): an empty name says what to enter under the field.
  name: z
    .string()
    .trim()
    .max(NAME_MAX)
    .refine((v) => v.length > 0, { params: { message: msg`Enter an objective name` } }),
  description: z.string().max(DESCRIPTION_MAX),
  // Required by the server (422 `mission_id` `required`); "" = nothing chosen yet.
  mission_id: z.string().min(1),
  // Create only (Year select, defaults to the page's year); edit keeps the objective's year.
  year: z.string(),
});

/** The division has no active mission: the server explains (422 `division_has_no_missions`). */
export const objectiveFormSchemaNoMissions = objectiveFormSchema.extend({ mission_id: z.string() });

/** One row of the mission list editor: `id` of a kept mission, null for a new one. */
export type MissionRow = { key: string; id: string | null; text: string };

export const statementFormSchema = z.object({
  vision: z.string().max(VISION_MAX),
  missions: z
    .array(
      z.object({
        key: z.string(),
        id: z.string().nullable(),
        // One line (contract): a line break is `invalid_format`, like the server's 422.
        text: z
          .string()
          .trim()
          .max(MISSION_TEXT_MAX)
          .refine((v) => v.length > 0, { params: { message: msg`Enter the mission text` } })
          .refine((v) => !/[\r\n]/u.test(v), {
            params: { message: msg`Enter the mission on one line` },
          }),
      }),
    )
    .max(MISSIONS_MAX),
});

/** Empty text → null (the API stores "nothing" as null, never ""). */
export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const numberMessage = msg`Enter a number between −1 trillion and 1 trillion`;

/** Locale-aware decimal text; `optional` allows "". */
export function decimalText(locale: string, { optional = false } = {}) {
  return z.string().superRefine((text, ctx) => {
    if (text.trim() === "") {
      if (!optional) ctx.addIssue({ code: "too_small", origin: "string", minimum: 1, input: text });
      return;
    }
    const value = parseDecimal(locale, text);
    if (value === null || Math.abs(value) > NUMBER_LIMIT)
      ctx.addIssue({ code: "custom", params: { message: numberMessage }, input: text });
  });
}

/** KPI definition ("how it is calculated"), contract `KpiCreate.definition` ≤ 1000. */
export const DEFINITION_MAX = 1000;

export type KpiFormValues = {
  name: string;
  definition: string;
  unit: string;
  /** Optional (package 5): "" = no starting value (null). */
  baseline: string;
  /** Optional (package 5): "" = no target, a monitoring KPI (R3). */
  target: string;
  tracking_only: boolean;
  direction: "higher_is_better" | "lower_is_better";
  frequency: "monthly" | "quarterly" | "yearly";
  aggregation: "sum" | "average" | "latest";
  actual_source: "manual" | "tasks_done" | "tasks_done_percent" | "checkins";
  actual: string;
  pic_id: UserSummary | null;
};

/** R10: default aggregation by unit ("%" → Average, anything else → Total); the API applies the same. */
export function defaultAggregation(unit: string): "sum" | "average" {
  return unit.trim() === "%" ? "average" : "sum";
}

export function kpiFormSchema(locale: string) {
  return z
    .object({
      name,
      definition: z.string().max(DEFINITION_MAX),
      unit: z.string().trim().max(UNIT_MAX),
      baseline: decimalText(locale, { optional: true }),
      target: decimalText(locale, { optional: true }),
      tracking_only: z.boolean(),
      direction: z.enum(["higher_is_better", "lower_is_better"]),
      frequency: z.enum(["monthly", "quarterly", "yearly"]),
      aggregation: z.enum(["sum", "average", "latest"]),
      actual_source: z.enum(["manual", "tasks_done", "tasks_done_percent", "checkins"]),
      actual: decimalText(locale, { optional: true }),
      pic_id: z.custom<UserSummary | null>(),
    })
    .superRefine((v, ctx) => {
      // Same rule as the API: an empty starting value counts as 0 (422 `kpi_target_equals_baseline`).
      const baseline = parseDecimal(locale, v.baseline) ?? 0;
      const target = parseDecimal(locale, v.target);
      if (target !== null && baseline === target)
        ctx.addIssue({
          code: "custom",
          path: ["target"],
          params: { message: msg`Enter a target different from the starting value` },
          input: v.target,
        });
    });
}
