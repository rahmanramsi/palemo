import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

const fieldByCode: Record<string, MessageDescriptor> = {
  required: msg`Enter a value`,
  too_long: msg`Shorten this value`,
  too_short: msg`Enter a longer value`,
  invalid_format: msg`Check the format of this value`,
  invalid_type: msg`Enter a valid value`,
  out_of_range: msg`Enter a value within the allowed range`,
  not_allowed: msg`Choose another value`,
  unknown_field: msg`This field can’t be changed here`,
  too_many: msg`Choose fewer items`,
  not_found: msg`Choose an available item`,
  invalid_parameter: msg`The request had an invalid value. Reload the page and try again.`,
  precondition_required: msg`The app sent an incomplete request. Reload the page and try again.`,
  login_failed: msg`Enter the email of an active user`,
  division_has_no_missions: msg`Add a mission to this division first`,
  kpi_sum_baseline_not_zero: msg`Leave empty or enter 0 for a KPI counted as a total`,
  kpi_target_equals_baseline: msg`Enter a target different from the starting value`,
  invalid_period: msg`Choose a period of this KPI’s year`,
  mention_not_allowed: msg`Mention only people who can see this task`,
  too_many_mentions: msg`Mention at most 20 people`,
  invalid_url: msg`Enter a link starting with http:// or https://`,
};

export function fieldErrorMessage(code: string): MessageDescriptor {
  return fieldByCode[code] ?? msg`Enter a different value`;
}

export function labelledFieldError(
  code: string,
  label: string,
  choice = false,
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
