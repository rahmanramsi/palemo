import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskReviewerSource } from "@/api/generated/model/taskReviewerSource";
import { HelpPopover } from "@/shared/display/help-popover";
import { NameList } from "@/shared/display/name-list";
import { PicAvatars } from "@/shared/display/pic-avatars";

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
  const source = task.reviewer_source ? i18n._(reviewerSourceLabels[task.reviewer_source]) : null;
  const names =
    task.reviewers.length > 0 ? <NameList names={task.reviewers.map((r) => r.name)} /> : t`None`;
  return { names, source, count: task.reviewers.length };
}

export function useReviewerLabel(task: Pick<TaskDetail, "reviewers">) {
  const { t } = useLingui();
  return task.reviewers.length > 1 ? t`Reviewers` : t`Reviewer`;
}

export function TaskReviewerValue({
  task,
}: {
  task: Pick<TaskDetail, "reviewers" | "reviewer_source">;
}) {
  const { t } = useLingui();
  const { names, source, count } = useReviewerSummary(task);
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1" data-task-reviewer="">
      {count > 1 ? (
        <PicAvatars people={task.reviewers} withName />
      ) : (
        <span className="min-w-0 [overflow-wrap:anywhere]">{names}</span>
      )}
      {source ? (
        <HelpPopover label={t`Reviewer`} triggerLabel={t`Reviewer source`}>
          {source}
        </HelpPopover>
      ) : null}
    </span>
  );
}
