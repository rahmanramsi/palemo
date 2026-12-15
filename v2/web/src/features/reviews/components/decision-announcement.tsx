import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { ReviewDecision } from "@/api/generated/model/reviewDecision";

export interface DecidedReview {
  reviewId: string;
  taskTitle: string;
  decision: ReviewDecision;
  remaining: number;
}

let last: { decided: DecidedReview; at: number } | null = null;
const listeners = new Set<() => void>();

export function announceDecision(decided: DecidedReview) {
  last = { decided, at: Date.now() };
  listeners.forEach((listener) => listener());
}

const RACED_MOUNT_WINDOW_MS = 3000;
const FILL_LIVE_REGION_AFTER_MOUNT_MS = 150;

export function useDecisionDoneText() {
  const { t } = useLingui();
  return (decision: ReviewDecision, title: string) =>
    decision === "approve"
      ? t`Approved “${title}”`
      : decision === "reject"
        ? t`Rejected “${title}”`
        : t`Revision requested for “${title}”`;
}

export function DecisionAnnouncement() {
  const { t } = useLingui();
  const doneText = useDecisionDoneText();
  const [decided, setDecided] = useState<DecidedReview | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const take = () => {
      if (!last || Date.now() - last.at > RACED_MOUNT_WINDOW_MS) return;
      const next = last.decided;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setDecided(next), FILL_LIVE_REGION_AFTER_MOUNT_MS);
    };
    take();
    listeners.add(take);
    return () => {
      listeners.delete(take);
      window.clearTimeout(timer);
    };
  }, []);
  const remaining = decided?.remaining ?? 0;
  return (
    <p
      role="status"
      className="flex w-fit max-w-full items-start gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium empty:sr-only"
    >
      {decided ? (
        <>
          <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-on-track" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <Link
              to="/reviews/$reviewId"
              params={{ reviewId: decided.reviewId }}
              className="underline underline-offset-4 hover:text-foreground"
            >
              {doneText(decided.decision, decided.taskTitle)}
            </Link>{" "}
            <span className="font-normal text-muted-foreground">{t`${remaining} remaining.`}</span>
          </span>
        </>
      ) : null}
    </p>
  );
}
