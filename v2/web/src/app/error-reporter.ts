// Browser error reporter (PLAN W12): sends uncaught errors to POST /api/v1/client-errors.
//
// - No personal data: route is the pathname with IDs replaced, never the query string or hash;
//   no form values, no user/tenant identifiers (the server derives those from the session).
// - Client-side limits: at most MAX_PER_WINDOW reports per minute, and each distinct error is
//   sent once per page load.
// - Never throws and never awaits on the caller's path.
//
// The scrubbing/limits/request live in error-report-send.ts. It is imported statically on purpose:
// a lazy chunk could fail to load exactly when reports matter most (offline, right after a deploy).
//
// Wiring: call `installErrorReporter()` once in src/main.tsx before rendering, and call
// `reportError(error)` from the React error boundary (`componentDidCatch` / router errorComponent).
//
// It uses plain `fetch` rather than the generated `reportClientError`, so a report never
// replaces the "last request ID" it is reporting and can never recurse through the mutator.

import { getLastRequestId, isApiError } from "@/api/client";
import { sendErrorReport } from "@/app/error-report-send";

/** Captured when the error happens. */
export type ErrorContext = {
  requestId: string | undefined;
  pathname: string;
  occurredAt: string;
};

let installed = false;

function shouldIgnore(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  // Expected API outcomes (4xx, offline) are handled in the UI; 5xx are worth a report.
  if (isApiError(error) && error.status < 500) return true;
  return false;
}

/** Report an error. Safe to call from anywhere (error boundary, catch blocks); never throws. */
export function reportError(error: unknown): void {
  try {
    if (shouldIgnore(error)) return;
    const context: ErrorContext = {
      requestId: (isApiError(error) ? error.requestId : undefined) ?? getLastRequestId(),
      pathname: window.location.pathname,
      occurredAt: new Date().toISOString(),
    };
    sendErrorReport(error, context);
  } catch {
    // Reporting must never break the app.
  }
}

function onError(event: ErrorEvent): void {
  // Resource load failures (img/script) have no `error`; cross-origin scripts give "Script error.".
  if (!event.error && (!event.message || event.message === "Script error.")) return;
  reportError(event.error ?? event.message);
}

function onRejection(event: PromiseRejectionEvent): void {
  reportError(event.reason);
}

/** Install global listeners once. Returns an uninstall function (for HMR). */
export function installErrorReporter(): () => void {
  if (installed || typeof window === "undefined") return () => undefined;
  installed = true;
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    installed = false;
  };
}
