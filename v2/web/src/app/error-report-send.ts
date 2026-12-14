// Sending part of the browser error reporter (see error-reporter.ts): scrubbing, per-page limits and
// the POST /api/v1/client-errors request. Imported statically so reports never depend on loading
// another chunk. Never throws.
import type { ErrorContext } from "@/app/error-reporter";
import { getReportClientErrorUrl } from "@/api/generated/endpoints/telemetry/telemetry";
import type { ClientErrorReport } from "@/api/generated/model/clientErrorReport";

const MAX_PER_WINDOW = 5;
const WINDOW_MS = 60_000;
const MAX_SEEN = 100;
// Spec limits: message 1000, error_name 200, stack 8000, route 500, last_request_id 128.
const MAX_MESSAGE = 1000;
const MAX_NAME = 200;
const MAX_STACK = 4000;
const MAX_ROUTE = 500;

const APP_VERSION: string =
  (import.meta.env.VITE_APP_VERSION as string | undefined) || import.meta.env.MODE;

const sentAt: number[] = [];
const seen = new Set<string>();

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi;
const LONG_NUMBER = /\d{6,}/g;
// Query string / hash after an absolute URL or a path (e.g. "/api/v1/tasks?q=..."). The stack's
// trailing ":line:col" is kept.
const URL_QUERY = /((?:https?:\/\/|\/)[^\s?#)'"]*)[?#][^\s)'"]*?(?=:\d+:\d+|[\s)'"]|$)/g;
const NUMERIC_SEGMENT = /\/\d+(?=\/|$)/g;

function scrub(text: string): string {
  return text
    .replace(URL_QUERY, "$1")
    .replace(EMAIL, "[email]")
    .replace(UUID, ":id")
    .replace(LONG_NUMBER, "[n]");
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

function cleanRoute(pathname: string): string {
  return truncate(pathname.replace(UUID, ":id").replace(NUMERIC_SEGMENT, "/:n"), MAX_ROUTE);
}

function normalize(error: unknown): { name: string | null; message: string; stack: string | null } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message || error.name, stack: error.stack ?? null };
  }
  if (typeof error === "string") return { name: null, message: error, stack: null };
  return { name: null, message: "Non-Error value thrown", stack: null };
}

function allow(signature: string): boolean {
  if (seen.has(signature)) return false;
  const now = Date.now();
  while (sentAt.length > 0 && now - (sentAt[0] ?? 0) > WINDOW_MS) sentAt.shift();
  if (sentAt.length >= MAX_PER_WINDOW) return false;
  sentAt.push(now);
  if (seen.size >= MAX_SEEN) seen.clear();
  seen.add(signature);
  return true;
}

export function sendErrorReport(error: unknown, context: ErrorContext): void {
  try {
    const { name, message, stack } = normalize(error);
    const cleanMessage = truncate(scrub(message), MAX_MESSAGE) || "Unknown error";
    const route = cleanRoute(context.pathname);
    if (!allow(`${name ?? ""}|${cleanMessage}|${route}`)) return;

    const requestId = context.requestId;
    const body: ClientErrorReport = {
      message: cleanMessage,
      error_name: name ? truncate(name, MAX_NAME) : null,
      stack: stack ? truncate(scrub(stack), MAX_STACK) : null,
      route,
      last_request_id: requestId ? truncate(requestId, 128) : null,
      app_version: truncate(APP_VERSION, 64),
      occurred_at: context.occurredAt,
    };

    void fetch(getReportClientErrorUrl(), {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  } catch {
    // Reporting must never break the app.
  }
}
