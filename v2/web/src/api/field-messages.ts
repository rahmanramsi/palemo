// Field-level validation messages (`errors[].code`, 422). Split from problem-messages.ts so the
// entry chunk carries only what the shell and the error pages need; forms (lazy) import this.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** Field-level validation codes (`errors[].code`, 422). */
const fieldByCode: Record<string, MessageDescriptor> = {
  required: msg`Enter a value`,
  too_long: msg`Shorten this value`,
  too_short: msg`Enter a longer value`,
  invalid_format: msg`Check the format of this value`,
  // Wrong JSON type, or null sent for a field that can't be empty.
  invalid_type: msg`Enter a valid value`,
  out_of_range: msg`Enter a value within the allowed range`,
  not_allowed: msg`Choose another value`,
  unknown_field: msg`This field can’t be changed here`,
  too_many: msg`Choose fewer items`,
  not_found: msg`Choose an available item`,
  invalid_parameter: msg`The request had an invalid value. Reload the page and try again.`,
  precondition_required: msg`The app sent an incomplete request. Reload the page and try again.`,
  // POST /auth/dev-login (development only): unknown, deactivated or ambiguous email.
  login_failed: msg`Enter the email of an active user`,
  // `mission_id` on objective create/update: the division has no active mission yet.
  division_has_no_missions: msg`Add a mission to this division first`,
  // `baseline` on KPI create/update: a scored check-in KPI counted as a total starts at 0.
  kpi_sum_baseline_not_zero: msg`Leave empty or enter 0 for a KPI counted as a total`,
  kpi_target_equals_baseline: msg`Enter a target different from the starting value`,
  // `period_start` on check-ins: not a period start of the KPI's frequency and year.
  invalid_period: msg`Choose a period of this KPI’s year`,
};

/** Message for one `errors[].code` (422). Unknown codes get a generic, still-polite message. */
export function fieldErrorMessage(code: string): MessageDescriptor {
  return fieldByCode[code] ?? msg`Enter a different value`;
}

/**
 * Field error that names the field by its label and says how to fix it (W-16, W-25): "Enter a full
 * name", "Choose a division" (the form adds the English article). `label` is the field label in
 * sentence case, lowercased at the start unless it is an acronym ("KPI"). `choice`: the control is a select or picker ("Choose …").
 * Returns undefined for codes without a labelled form (the generic message is used then).
 */
export function labelledFieldError(
  code: string,
  label: string,
  choice = false,
  /** Known bound of an `out_of_range` error (client-side number checks). */
  bounds?: { min?: number; max?: number },
): MessageDescriptor | undefined {
  switch (code) {
    case "required":
      return choice ? msg`Choose ${label}` : msg`Enter ${label}`;
    case "too_long":
      return msg`Shorten ${label}`;
    case "too_short":
      return msg`Enter a longer ${label}`;
    case "invalid_format":
    case "invalid_type":
      return choice ? msg`Choose a valid ${label}` : msg`Enter a valid ${label}`;
    case "out_of_range": {
      const min = bounds?.min;
      const max = bounds?.max;
      if (min !== undefined) return msg`Enter ${label} of at least ${min}`;
      if (max !== undefined) return msg`Enter ${label} of at most ${max}`;
      return msg`Enter ${label} within the allowed range`;
    }
    case "not_allowed":
    case "not_found":
      return msg`Choose another ${label}`;
    case "too_many":
      return msg`Choose fewer for ${label}`;
    default:
      return undefined;
  }
}
