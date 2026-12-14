// Client-side rules for the audit filters (contract: GET /audit). The server enforces the same
// rules with 422; checking them here lets the page explain an invalid combination inline (also for
// a hand-edited URL) instead of sending a request that can only fail.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { AuditEntityType } from "@/api/generated/model/auditEntityType";
import { daysBetween } from "@/shared/lib/org-date";

/** Max span of `from`..`to` when both are set (contract: 366 days, `to` exclusive). */
export const MAX_RANGE_DAYS = 366;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type AuditFilterValues = {
  /** Contract enum `AuditEntityType`, "" for all types. */
  entity_type: AuditEntityType | "";
  entity_id: string;
  actor_id: string;
  /** Calendar days "YYYY-MM-DD" (both inclusive in the UI). */
  from: string;
  to: string;
};

export type AuditFilterField = keyof AuditFilterValues;
export type AuditFilterIssues = Partial<Record<AuditFilterField, MessageDescriptor>>;

export const rangeRule = msg`Choose a range of at most ${MAX_RANGE_DAYS} days`;

/** Returns the problems of a filter combination, keyed by the field to show them on. */
export function validateAuditFilters(v: AuditFilterValues): AuditFilterIssues {
  const issues: AuditFilterIssues = {};
  const type = v.entity_type;
  const id = v.entity_id.trim();
  if (id && !UUID_PATTERN.test(id)) {
    issues.entity_id = msg`Enter a full ID of 36 characters, like 0190f5c2-…`;
  } else if (id && !type) {
    issues.entity_id = msg`Choose an entity type first`;
  }
  const from = ISO_DATE_PATTERN.test(v.from) ? v.from : "";
  const to = ISO_DATE_PATTERN.test(v.to) ? v.to : "";
  if (from && to) {
    // The UI day range [from, to] is sent as [from 00:00, to + 1 day 00:00).
    const span = daysBetween(from, to) + 1;
    if (span < 1) issues.to = msg`Enter an end date on or after the start date`;
    else if (span > MAX_RANGE_DAYS) issues.to = rangeRule;
  }
  return issues;
}

export function hasIssues(issues: AuditFilterIssues): boolean {
  return Object.keys(issues).length > 0;
}

/** Keys whose value could look secret; their values are never shown (defense in depth). */
const SENSITIVE_KEY = /pass(word)?|token|secret|session|cookie|hash|api_?key|credential|otp|salt/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}
