// Decision form schema (full zod; only in the lazy decision chunk). Contract ReviewDecisionRequest:
// notes ≤ 4000, required (non-blank) for request_revision and reject (422 review_notes_required).
import { msg } from "@lingui/core/macro";
import { z } from "zod";

export const NOTES_MAX = 4000;

export const decisionValues = ["approve", "request_revision", "reject"] as const;

/** True when the chosen decision needs a note (shown as REQUIRED, K-UX13). */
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
        // Names the field by its label (W-16): "Notes for the assignee".
        params: { message: msg`Enter notes for the assignee` },
      });
    }
  });

export type DecisionFormValues = z.infer<typeof decisionFormSchema>;
