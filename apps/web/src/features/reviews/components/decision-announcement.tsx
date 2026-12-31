import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import { cn } from "@/shared/lib/utils";

export interface DecidedReview {
  taskId: string;
  taskTitle: string;
  decision: ReviewDecision;
  remaining: number;
}

let last: { decided: DecidedReview; at: number } | null = null;

export function announceDecisionOnNextPage(decided: DecidedReview) {
  last = { decided, at: Date.now() };
}

const NEXT_PAGE_WINDOW_MS = 10_000;

const waitingAnnouncement = () =>
  last && Date.now() - last.at <= NEXT_PAGE_WINDOW_MS ? last.decided : null;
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
  const [decided] = useState(waitingAnnouncement);
  const [announced, setAnnounced] = useState(false);
  useEffect(() => {
    if (!decided) return;
    const timer = window.setTimeout(() => {
      last = null;
      setAnnounced(true);
    }, FILL_LIVE_REGION_AFTER_MOUNT_MS);
    return () => window.clearTimeout(timer);
  }, [decided]);
  return (
    <>
      <p role="status" className={cn(announcementClass, "empty:sr-only")}>
        {decided && announced ? <DecidedText decided={decided} /> : null}
      </p>
      {decided && !announced ? (
        <p aria-hidden="true" inert className={cn(announcementClass, "invisible")}>
          <DecidedText decided={decided} />
        </p>
      ) : null}
    </>
  );
}

const announcementClass =
  "flex w-fit max-w-full items-start gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium";

function DecidedText({ decided }: { decided: DecidedReview }) {
  const { t } = useLingui();
  const doneText = useDecisionDoneText();
  const { remaining } = decided;
  return (
    <>
      <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-success" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <Link
          to="/tasks/$taskId"
          params={{ taskId: decided.taskId }}
          className="underline underline-offset-4 hover:text-foreground"
        >
          {doneText(decided.decision, decided.taskTitle)}
        </Link>{" "}
        {remaining > 0 ? (
          <span className="font-normal text-muted-foreground">{t`${remaining} remaining`}</span>
        ) : null}
      </span>
    </>
  );
}
