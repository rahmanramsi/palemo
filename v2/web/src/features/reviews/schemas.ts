import { msg } from "@lingui/core/macro";
import { z } from "zod";

export const NOTES_MAX = 4000;

export const decisionValues = ["approve", "request_revision", "reject"] as const;

export function notesRequired(decision: string): boolean {
  return decision === "request_revision" || decision === "reject";
}

export const decisionFormSchema = z
  .object({
    decision: z.string(),
    notes: z.string().max(NOTES_MAX),
  })
  .superRefine((value, ctx) => {
    if (!(decisionValues as readonly string[]).includes(value.decision)) {
      ctx.addIssue({
        code: "custom",
        path: ["decision"],
        params: { message: msg`Choose a decision` },
      });
    }
    if (notesRequired(value.decision) && value.notes.trim() === "") {
      ctx.addIssue({
        code: "custom",
        path: ["notes"],
        params: { message: msg`Enter notes for the PIC` },
      });
    }
  });

export type DecisionFormValues = z.infer<typeof decisionFormSchema>;
