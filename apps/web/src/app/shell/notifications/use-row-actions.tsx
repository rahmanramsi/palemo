import { useLingui } from "@lingui/react/macro";
import { useState, type ReactNode, type RefObject } from "react";

import { createIdempotencyKey } from "@/api/client";
import { toast } from "@/components/ui/toast-manager";
import { UnfollowArchiveDialog } from "@/features/collaboration/components/unfollow-archive-dialog";
import { rowAfterRemoval, type InboxRowAction } from "@/features/collaboration/inbox-model";
import {
  useArchiveSubjects,
  useMarkSubjectsRead,
  useMarkSubjectsUnread,
  useUnarchiveSubjects,
  useUndoInbox,
  useUnfollowArchive,
} from "@/features/collaboration/queries";
import { useSnoozeDialog } from "@/features/collaboration/snooze";

const UNDO_MS = 10_000;
const FOCUS_WAIT_FRAMES = 120;

function rowOf(list: HTMLElement | null, id: string): HTMLElement | undefined {
  return [...(list?.querySelectorAll<HTMLElement>("[data-slot=inbox-row]") ?? [])].find(
    (row) => row.dataset["subjectId"] === id,
  );
}

function focusAfterRemoval(
  areaRef: RefObject<HTMLElement | null>,
  removedId: string,
  nextId: string | null,
) {
  let frames = 0;
  const step = () => {
    frames += 1;
    const waiting =
      rowOf(areaRef.current, removedId) !== undefined ||
      document.querySelector('[data-slot="alert-dialog-content"]') !== null;
    if (waiting) {
      if (frames < FOCUS_WAIT_FRAMES) requestAnimationFrame(step);
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const next = nextId
      ? rowOf(areaRef.current, nextId)?.querySelector<HTMLElement>(
          "a[href], [tabindex='0'], button",
        )
      : undefined;
    (next ?? areaRef.current)?.focus();
  };
  requestAnimationFrame(step);
}

export interface RowActions {
  markRead: (subjectId: string) => void;
  run: (action: InboxRowAction, subjectId: string) => void;
  unfollow: (taskId: string, withSubtasks: boolean) => void;
  pickSnoozeDate: (taskId: string) => void;
  snoozed: (taskId: string) => void;
  dialogs: ReactNode;
}

export function useRowActions(
  areaRef: RefObject<HTMLElement | null>,
  ids: readonly string[],
  onError: (error: unknown) => void,
): RowActions {
  const { t } = useLingui();
  const read = useMarkSubjectsRead();
  const unread = useMarkSubjectsUnread();
  const archive = useArchiveSubjects();
  const unarchive = useUnarchiveSubjects();
  const unfollowArchive = useUnfollowArchive();
  const undo = useUndoInbox();
  const snoozeDialog = useSnoozeDialog();
  const [askingFor, setAskingFor] = useState<string | null>(null);

  const removed = (id: string) => focusAfterRemoval(areaRef, id, rowAfterRemoval(ids, id));

  const markRead = (subjectId: string) => read.mutate([subjectId], { onError });

  const run = (action: InboxRowAction, subjectId: string) => {
    if (action === "read") markRead(subjectId);
    else if (action === "unread") unread.mutate([subjectId], { onError });
    else if (action === "archive") {
      archive.mutate([subjectId], {
        onError,
        onSuccess: () => {
          toast.add({
            type: "success",
            title: t`Archived`,
            timeout: UNDO_MS,
            actionProps: {
              children: t`Undo`,
              onClick: () => unarchive.mutate([subjectId], { onError }),
            },
          });
        },
      });
      removed(subjectId);
    }
  };

  const runUnfollow = (taskId: string, includeSubtasks: boolean) => {
    unfollowArchive.mutate(
      { subjectId: taskId, includeSubtasks, key: createIdempotencyKey() },
      {
        onError,
        onSuccess: ({ undo_token: token }) => {
          toast.add({
            type: "success",
            title: t`Unfollowed and archived`,
            ...(token
              ? {
                  timeout: UNDO_MS,
                  actionProps: {
                    children: t`Undo`,
                    onClick: () => undo.mutate({ token, restoresFollow: true }, { onError }),
                  },
                }
              : {}),
          });
        },
      },
    );
    removed(taskId);
  };

  return {
    markRead,
    run,
    unfollow: (taskId, withSubtasks) => {
      if (withSubtasks) setAskingFor(taskId);
      else runUnfollow(taskId, false);
    },
    pickSnoozeDate: snoozeDialog.pickDate,
    snoozed: removed,
    dialogs: (
      <>
        {snoozeDialog.node}
        <UnfollowArchiveDialog
          open={askingFor !== null}
          onOpenChange={(open) => {
            if (!open) setAskingFor(null);
          }}
          onChoose={(withSubtasks) => {
            if (askingFor) runUnfollow(askingFor, withSubtasks);
          }}
        />
      </>
    ),
  };
}
