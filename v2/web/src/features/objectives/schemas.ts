import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { Kpi } from "@/api/generated/model/kpi";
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
  name: z
    .string()
    .trim()
    .max(NAME_MAX)
    .refine((v) => v.length > 0, { params: { message: msg`Enter an objective name` } }),
  description: z.string().max(DESCRIPTION_MAX),
  mission_id: z.string().min(1),
  year: z.string(),
  review_required: z.boolean(),
});

export const objectiveFormSchemaNoMissions = objectiveFormSchema.extend({ mission_id: z.string() });

export type MissionRow = { key: string; id: string | null; text: string };

const missionText = z
  .string()
  .trim()
  .max(MISSION_TEXT_MAX)
  .refine((v) => v.length > 0, { params: { message: msg`Enter the mission text` } })
  .refine((v) => !/[\r\n]/u.test(v), {
    params: { message: msg`Enter the mission on one line` },
  });

const vision = z.string().max(VISION_MAX);

export const statementFormSchema = z.object({
  vision,
  missions: z
    .array(z.object({ key: z.string(), id: z.string().nullable(), text: missionText }))
    .max(MISSIONS_MAX),
});

export const visionFormSchema = z.object({ vision });

export const missionFormSchema = z.object({ text: missionText });

export function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const numberMessage = msg`Enter a number between −1 trillion and 1 trillion`;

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

export const DEFINITION_MAX = 1000;

export type KpiFormValues = {
  name: string;
  definition: string;
  unit: string;
  baseline: string;
  target: string;
  tracking_only: boolean;
  evidence_required: boolean;
  direction: "higher_is_better" | "lower_is_better";
  frequency: "monthly" | "quarterly" | "yearly";
  aggregation: "sum" | "average" | "latest";
  actual_source: "manual" | "tasks_done" | "tasks_done_percent" | "checkins";
  actual: string;
  pic_ids: UserSummary[];
};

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
      evidence_required: z.boolean(),
      direction: z.enum(["higher_is_better", "lower_is_better"]),
      frequency: z.enum(["monthly", "quarterly", "yearly"]),
      aggregation: z.enum(["sum", "average", "latest"]),
      actual_source: z.enum(["manual", "tasks_done", "tasks_done_percent", "checkins"]),
      actual: decimalText(locale, { optional: true }),
      pic_ids: z.custom<UserSummary[]>(),
    })
    .superRefine((v, ctx) => {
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

export function kpiTakesNegativeValues(kpi: Kpi): boolean {
  const below = (value: number | null | undefined) =>
    value !== null && value !== undefined && value < 0;
  return (
    below(kpi.baseline_value) ||
    below(kpi.target_value) ||
    below(kpi.actual) ||
    (kpi.periods ?? []).some((p) => below(p.checkin?.value))
  );
}
