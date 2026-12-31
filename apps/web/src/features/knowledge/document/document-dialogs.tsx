import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { toast } from "@/components/ui/toast-manager";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import { saveVersion } from "@/features/knowledge/document/document-api";
import type { SessionControls } from "@/features/knowledge/document/leaving";
import type { KnowledgeChanges } from "@/features/knowledge/mutations";
import { recallListSearch } from "@/shared/lib/list-memory";
import { lazyWithRetry } from "@/shared/lib/lazy";

const DetailsDialog = lazyWithRetry(() => import("@/features/knowledge/components/details-dialog"));
const ShareDialog = lazyWithRetry(() => import("@/features/knowledge/components/share-dialog"));
const NameVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/name-version-dialog"),
);
const DeleteKnowledgeDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/delete-knowledge-dialog"),
);
const RestoreVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/restore-version-dialog"),
);
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));

export type DialogName = "details" | "share" | "name" | "delete" | "restore" | "task";

export function useDocumentDialogs(onDismissed: () => void) {
  const [current, setCurrent] = useState<DialogName | null>(null);
  const [mounted, setMounted] = useState<ReadonlySet<DialogName>>(new Set());
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [task, setTask] = useState({ title: "", asked: 0 });
  const open = (next: DialogName) => {
    setMounted((before) => new Set(before).add(next));
    setCurrent(next);
  };
  return {
    current,
    mounted,
    restoreTarget,
    task,
    open,
    askRestore: (target: RestoreTarget) => {
      setRestoreTarget(target);
      open("restore");
    },
    createTask: (title: string) => {
      setTask(({ asked }) => ({ title, asked: asked + 1 }));
      open("task");
    },
    dismiss: () => {
      setCurrent(null);
      requestAnimationFrame(onDismissed);
    },
  };
}

export function DocumentDialogs({
  dialogs,
  item,
  session,
  apply,
  picturesReady,
  onRestored,
  onDeleting,
  onDeleted,
}: {
  dialogs: ReturnType<typeof useDocumentDialogs>;
  item: KnowledgeDetail;
  session: SessionControls;
  apply: (changes: KnowledgeChanges) => Promise<unknown>;
  picturesReady: () => Promise<boolean>;
  onRestored: () => void;
  onDeleting: () => void;
  onDeleted: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { current, mounted, restoreTarget, task, dismiss } = dialogs;
  return (
    <Suspense fallback={null}>
      {mounted.has("details") ? (
        <DetailsDialog
          key={`details:${current === "details"}`}
          item={item}
          open={current === "details"}
          onClose={dismiss}
          onSave={apply}
        />
      ) : null}
      {mounted.has("share") ? (
        <ShareDialog
          key={`share:${item.status}:${current === "share"}`}
          item={item}
          open={current === "share"}
          onClose={dismiss}
          onSave={async (changes) => {
            await apply(changes);
            toast.add({
              type: "success",
              title: changes.status ? t`Published` : t`Sharing saved`,
            });
          }}
        />
      ) : null}
      {mounted.has("name") ? (
        <NameVersionDialog
          key={`name:${current === "name"}`}
          open={current === "name"}
          onClose={dismiss}
          onSave={async (name, key) => {
            if (!(await picturesReady())) return;
            await session.flushOrThrow();
            const next = await session.enqueue(() =>
              saveVersion(queryClient, session.latest(), key, name),
            );
            session.openedWith(next);
            toast.add({ type: "success", title: t`Version saved` });
          }}
        />
      ) : null}
      {mounted.has("restore") && restoreTarget ? (
        <RestoreVersionDialog
          item={item}
          version={restoreTarget}
          open={current === "restore"}
          onOpenChange={(open) => {
            if (!open) dismiss();
          }}
          beforeRestore={async () => {
            if (!(await picturesReady())) return null;
            await session.flushOrThrow();
            return session.latest();
          }}
          onRestored={onRestored}
        />
      ) : null}
      {mounted.has("delete") ? (
        <DeleteKnowledgeDialog
          item={item}
          open={current === "delete"}
          onOpenChange={(open) => {
            if (!open) dismiss();
          }}
          onDeleted={() => {
            onDeleting();
            void navigate({
              to: "/knowledge",
              search: recallListSearch("/knowledge", {}),
              replace: true,
            }).then(onDeleted);
          }}
        />
      ) : null}
      {mounted.has("task") ? (
        <CreateTaskDialog
          key={`task:${task.asked}`}
          parent={{ kind: "standalone", divisionId: item.division_id }}
          initialTitle={task.title}
          open={current === "task"}
          onClose={dismiss}
        />
      ) : null}
    </Suspense>
  );
}
