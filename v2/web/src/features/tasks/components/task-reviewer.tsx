import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskReviewerSource } from "@/api/generated/model/taskReviewerSource";
import { HelpPopover } from "@/shared/display/help-popover";

export const reviewerSourceLabels: Record<TaskReviewerSource, MessageDescriptor> = {
  task: msg`Set on this task`,
  project: msg`Project reviewers`,
  objective: msg`Objective reviewers`,
  division_supervisors: msg`Division supervisors`,
  managers: msg`Managers`,
  admins: msg`Admins`,
};

export function useReviewerSummary(task: Pick<TaskDetail, "reviewers" | "reviewer_source">) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const names = task.reviewers.map((r) => r.name).join(", ");
  const source = task.reviewer_source ? i18n._(reviewerSourceLabels[task.reviewer_source]) : null;
  return { names: names || t`None`, source };
}

export function TaskReviewerValue({
  task,
}: {
  task: Pick<TaskDetail, "reviewers" | "reviewer_source">;
}) {
  const { t } = useLingui();
  const { names, source } = useReviewerSummary(task);
  return (
    <span className="inline-flex min-w-0 items-center gap-1" data-task-reviewer="">
      <span className="min-w-0 [overflow-wrap:anywhere]">{names}</span>
      {source ? (
        <HelpPopover label={t`Reviewer`} triggerLabel={t`Reviewer source`}>
          {source}
        </HelpPopover>
      ) : null}
    </span>
  );
}
