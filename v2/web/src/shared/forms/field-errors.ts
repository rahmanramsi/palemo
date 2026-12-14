// Turning field errors (Zod issues, API `errors[].code`, custom messages) into translated text, and
// deciding when a field shows its error (UX §8.3).
import type { MessageDescriptor } from "@lingui/core";
import type { AnyFieldMeta } from "@tanstack/react-form";

import { fieldErrorMessage } from "@/api/field-messages";

/** Server field error stored in a field's `errorMap.onServer` (see useApiFormErrors). */
export type ServerFieldError = { apiCode: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDescriptor(value: unknown): value is MessageDescriptor {
  return isRecord(value) && typeof value["id"] === "string";
}

/**
 * Maps a Zod 4 issue onto the API's field error codes so client and server validation share the one
 * central message map (src/api/problem-messages.ts).
 */
function zodIssueCode(issue: Record<string, unknown>): string | undefined {
  const origin = issue["origin"];
  switch (issue["code"]) {
    case "invalid_type":
      return issue["input"] == null ? "required" : "invalid_type";
    case "too_small":
      if ((origin === "string" || origin === "array") && issue["minimum"] === 1) return "required";
      return origin === "string" || origin === "array" ? "too_short" : "out_of_range";
    case "too_big":
      if (origin === "array" || origin === "set") return "too_many";
      return origin === "string" ? "too_long" : "out_of_range";
    case "invalid_format":
      return "invalid_format";
    case "invalid_value":
    case "invalid_union":
      return "not_allowed";
    default:
      return undefined;
  }
}

/** The API field code behind a field error (server 422 or a mapped Zod issue), if any. */
export function fieldErrorCode(error: unknown): string | undefined {
  if (!isRecord(error)) return undefined;
  if (typeof error["apiCode"] === "string") return error["apiCode"];
  if (error["code"] === "custom" || isDescriptor(error)) return undefined;
  return zodIssueCode(error);
}

/**
 * Bounds of a range error (Zod `too_small` / `too_big` issues on numbers, F-after-061), so the
 * message can say "Enter weight from 0 to 100". Server 422 errors carry no bounds.
 */
export function fieldErrorBounds(error: unknown): { min?: number; max?: number } | undefined {
  if (!isRecord(error) || error["origin"] !== "number") return undefined;
  const value = error["code"] === "too_small" ? error["minimum"] : error["maximum"];
  if (typeof value !== "number" && typeof value !== "bigint") return undefined;
  if (error["inclusive"] === false) return undefined;
  return error["code"] === "too_small" ? { min: Number(value) } : { max: Number(value) };
}

/**
 * Translatable message for one field error. Accepted shapes:
 * - `{ apiCode }` (server 422) and Zod issues → `fieldErrorMessage(code)`;
 * - a `MessageDescriptor` (`msg\`...\``), e.g. from `.refine(fn, { params: { message: msg\`…\` } })`
 *   or returned by a custom validator;
 * - a plain string (already translated, e.g. built with `t` at schema creation time).
 */
export function fieldErrorDescriptor(error: unknown): MessageDescriptor | string | undefined {
  if (error == null || error === false) return undefined;
  if (typeof error === "string") return error;
  if (isDescriptor(error)) return error;
  if (!isRecord(error)) return undefined;
  if (typeof error["apiCode"] === "string") return fieldErrorMessage(error["apiCode"]);
  if (error["code"] === "custom") {
    const params = error["params"];
    if (isRecord(params) && isDescriptor(params["message"])) return params["message"];
    if (typeof error["message"] === "string") return error["message"];
  }
  const code = zodIssueCode(error);
  if (code) return fieldErrorMessage(code);
  return typeof error["message"] === "string" ? error["message"] : fieldErrorMessage("unknown");
}

/**
 * Error timing (UX §8.3): a field shows its error after the whole form was submitted once, after it
 * was changed and left (blur), or when the server rejected it. A field that was only tabbed through
 * stays quiet. Errors are recomputed on change (form validators `onChange`), so once shown they
 * disappear as soon as the value is fixed.
 */
export function shouldShowFieldError(meta: AnyFieldMeta, submissionAttempts: number): boolean {
  if (meta.errors.length === 0) return false;
  if (meta.errorMap.onServer !== undefined) return true;
  return submissionAttempts > 0 || (meta.isDirty && meta.isBlurred);
}
