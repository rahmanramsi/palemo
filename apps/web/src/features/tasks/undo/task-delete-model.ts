import type { AnyRouter } from "@tanstack/react-router";

import { isApiError } from "@/api/client";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

export const TASK_DELETE_UNDO_MS = 10_000;

export type LostParent = "task" | "project" | "kpi";

const parentFields: Record<string, LostParent> = {
  parent_task_id: "task",
  project_id: "project",
  kpi_id: "kpi",
};

export function lostParentOf(error: unknown): LostParent | null {
  if (!isApiError(error) || error.code !== "task_parent_deleted") return null;
  const field = error.errors[0]?.field;
  return (field && parentFields[field]) || null;
}

export function isAlreadyRestored(error: unknown): boolean {
  return isApiError(error) && error.code === "invalid_status_transition";
}

export function mayRestoreAgain(error: unknown): boolean {
  if (!isApiError(error)) return true;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

type LeaveRouter = Pick<AnyRouter, "history" | "subscribe"> & {
  state: { location: { pathname: string; state: object } };
};

const showsPage = (router: LeaveRouter, pathname: string) =>
  router.state.location.pathname === pathname;

const hasEarlierPage = (router: LeaveRouter) =>
  ((router.state.location.state as { __TSR_index?: number }).__TSR_index ?? 0) > 0;

export function leavePage(
  router: LeaveRouter,
  pathname: string,
  { fallback, onLeft }: { fallback: () => void; onLeft: () => void },
): void {
  if (!showsPage(router, pathname)) {
    onLeft();
    return;
  }
  const stop = router.subscribe("onResolved", () => {
    if (!showsPage(router, pathname)) {
      stop();
      onLeft();
      return;
    }
    goBack();
  });
  const goBack = () => {
    skipNextDiscardGuard();
    if (hasEarlierPage(router)) router.history.back();
    else fallback();
  };
  goBack();
}
