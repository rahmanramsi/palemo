import { useLingui } from "@lingui/react/macro";
import { Suspense, useRef, type ReactNode } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { ownReviewers, selfUnlessListed, taskFieldAccess } from "@/features/tasks/edit-model";
import { InlineTrigger, LockedValue } from "@/features/tasks/inline/inline-trigger";
import { PeopleListPopup, preloadPeopleList } from "@/features/tasks/inline/lazy-popups";
import { useDirectSave, useFieldSaving } from "@/features/tasks/inline/use-direct-save";
import { useOpenedTask } from "@/features/tasks/inline/use-opened-task";
import { REVIEWER_MAX } from "@/shared/tasks/schema";

export function ReviewerControl({ task, children }: { task: TaskDetail; children: ReactNode }) {
  const { t } = useLingui();
  const { me } = useSession();
  const access = taskFieldAccess(task);
  const saving = useFieldSaving(task.id, ["reviewer_ids"]);
  const save = useDirectSave(task.id);
  const popup = useOpenedTask(task, saving !== "idle");
  const ref = useRef<HTMLButtonElement>(null);
  if (!access.reviewers && !popup.open) {
    return <LockedValue reason={access.reviewersLock}>{children}</LockedValue>;
  }
  const names = task.reviewers.map((r) => r.name).join(", ") || t`None`;
  const own = ownReviewers(popup.opened);
  const hidden = [
    ...popup.opened.assignees.map((a) => a.id),
    ...selfUnlessListed(me?.user.id, own),
  ];
  const severalLabel = t`Multiple reviewers`;
  const saveIds = (ids: string[]) => void save(popup.opened, { reviewer_ids: ids });
  return (
    <>
      <InlineTrigger
        ref={ref}
        label={t`Reviewer: ${names}`}
        saving={saving}
        inFacts
        aria-haspopup="dialog"
        aria-expanded={popup.open}
        onPointerEnter={preloadPeopleList}
        onFocus={preloadPeopleList}
        onClick={popup.toggle}
        data-task-reviewer-control=""
      >
        {children}
      </InlineTrigger>
      {popup.mounted ? (
        <Suspense fallback={null}>
          <PeopleListPopup
            key={popup.opening}
            open={popup.open}
            onOpenChange={popup.setOpen}
            title={t`Reviewer`}
            divisionId={popup.opened.division_id}
            topOption={t`Default`}
            value={own[0] ?? null}
            hidden={hidden}
            onPick={(person) => {
              const next = person ? [person.id] : [];
              if (next.join() !== own.map((r) => r.id).join()) saveIds(next);
            }}
            several={{
              label: severalLabel,
              title: severalLabel,
              value: own,
              hidden,
              max: REVIEWER_MAX,
              startOpen: own.length > 1,
              topOption: true,
              onSave: (people) => saveIds(people.map((p) => p.id)),
            }}
            triggerRef={ref}
          />
        </Suspense>
      ) : null}
    </>
  );
}
