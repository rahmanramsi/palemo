import type { MessageDescriptor } from "@lingui/core";
import type { AnyFieldMeta } from "@tanstack/react-form";

import { fieldErrorMessage } from "@/api/field-messages";

export type ServerFieldError = { apiCode: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDescriptor(value: unknown): value is MessageDescriptor {
  return isRecord(value) && typeof value["id"] === "string";
}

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

export function fieldErrorCode(error: unknown): string | undefined {
  if (!isRecord(error)) return undefined;
  if (typeof error["apiCode"] === "string") return error["apiCode"];
  if (error["code"] === "custom" || isDescriptor(error)) return undefined;
  return zodIssueCode(error);
}

export function fieldErrorBounds(error: unknown): { min?: number; max?: number } | undefined {
  if (!isRecord(error) || error["origin"] !== "number") return undefined;
  const value = error["code"] === "too_small" ? error["minimum"] : error["maximum"];
  if (typeof value !== "number" && typeof value !== "bigint") return undefined;
  if (error["inclusive"] === false) return undefined;
  return error["code"] === "too_small" ? { min: Number(value) } : { max: Number(value) };
}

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

export function shouldShowFieldError(meta: AnyFieldMeta, submissionAttempts: number): boolean {
  if (meta.errors.length === 0) return false;
  if (meta.errorMap.onServer !== undefined) return true;
  return submissionAttempts > 0 || (meta.isDirty && meta.isBlurred);
}
