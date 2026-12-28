import { getLastRequestId, isApiError } from "@/api/client";
import { sendErrorReport } from "@/app/error-report-send";

export type ErrorContext = {
  requestId: string | undefined;
  pathname: string;
  occurredAt: string;
};

let installed = false;

function isExpectedOutcomeNotWorthReporting(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  if (isApiError(error) && error.status < 500) return true;
  return false;
}

export function reportError(error: unknown): void {
  try {
    if (isExpectedOutcomeNotWorthReporting(error)) return;
    const context: ErrorContext = {
      requestId: (isApiError(error) ? error.requestId : undefined) ?? getLastRequestId(),
      pathname: window.location.pathname,
      occurredAt: new Date().toISOString(),
    };
    sendErrorReport(error, context);
  } catch {}
}

const OPAQUE_CROSS_ORIGIN_SCRIPT_ERROR = "Script error.";

function onError(event: ErrorEvent): void {
  if (!event.error && (!event.message || event.message === OPAQUE_CROSS_ORIGIN_SCRIPT_ERROR))
    return;
  reportError(event.error ?? event.message);
}

function onRejection(event: PromiseRejectionEvent): void {
  reportError(event.reason);
}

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
