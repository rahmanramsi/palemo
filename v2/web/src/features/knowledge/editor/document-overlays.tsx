import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import { saveNamedVersion } from "@/features/knowledge/editor/api";
import type { SessionControls } from "@/features/knowledge/editor/document-screen-parts";
import type { KnowledgeChanges } from "@/features/knowledge/mutations";
import { forgetKnowledge } from "@/features/knowledge/queries";
import { downloadKnowledgeVersion } from "@/features/knowledge/versions";
import { lazyWithRetry } from "@/shared/lib/lazy";

const InfoSheet = lazyWithRetry(() => import("@/features/knowledge/components/info-sheet"));
const DetailsDialog = lazyWithRetry(() => import("@/features/knowledge/components/details-dialog"));
const ShareDialog = lazyWithRetry(() => import("@/features/knowledge/components/share-dialog"));
const NameVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/name-version-dialog"),
);
const VersionHistorySheet = lazyWithRetry(
  () => import("@/features/knowledge/components/version-history-sheet"),
);
const DeleteKnowledgeDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/delete-knowledge-dialog"),
);
const RestoreVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/restore-version-dialog"),
);
const ActivitySheet = lazyWithRetry(() => import("@/features/knowledge/components/activity-sheet"));

export type OverlayName =
  | "info"
  | "details"
  | "share"
  | "name"
  | "history"
  | "comments"
  | "activity"
  | "delete"
  | "restore";

export function useDocumentOverlays(onDismissed: () => void) {
  const [current, setCurrent] = useState<OverlayName | null>(null);
  const [mounted, setMounted] = useState<ReadonlySet<OverlayName>>(new Set());
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const open = (next: OverlayName) => {
    setMounted((prev) => new Set(prev).add(next));
    setCurrent(next);
  };
  const close = () => setCurrent(null);
  const dismiss = () => {
    close();
    requestAnimationFrame(onDismissed);
  };
  return { current, mounted, restoreTarget, setRestoreTarget, open, close, dismiss };
}

export function DocumentOverlays({
  overlays,
  item,
  session,
  editable,
  versionId,
  apply,
  onAskRestore,
  onRestored,
  markLeft,
}: {
  overlays: ReturnType<typeof useDocumentOverlays>;
  item: KnowledgeDetail;
  session: SessionControls;
  editable: boolean;
  versionId: string | undefined;
  apply: (changes: KnowledgeChanges) => Promise<unknown>;
  onAskRestore: (target: RestoreTarget) => void;
  onRestored: () => void;
  markLeft: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { current: overlay, mounted, restoreTarget, open, close, dismiss } = overlays;
  return (
    <>
      {mounted.has("info") ? (
        <InfoSheet
          item={item}
          open={overlay === "info"}
          onClose={dismiss}
          onEditDetails={editable ? () => open("details") : undefined}
        />
      ) : null}
      {mounted.has("details") ? (
        <DetailsDialog
          key={String(overlay === "details")}
          item={item}
          open={overlay === "details"}
          onClose={dismiss}
          onSave={apply}
        />
      ) : null}
      {mounted.has("share") ? (
        <ShareDialog
          key={`${item.status}:${overlay === "share"}`}
          item={item}
          open={overlay === "share"}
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
          key={String(overlay === "name")}
          open={overlay === "name"}
          onClose={dismiss}
          onSave={async (name, key) => {
            await session.flushOrThrow();
            const next = await session.enqueue(() =>
              saveNamedVersion(queryClient, session.latest(), name, key),
            );
            session.openedWith(next);
            toast.add({ type: "success", title: t`Version saved` });
          }}
        />
      ) : null}
      {mounted.has("history") ? (
        <VersionHistorySheet
          item={item}
          open={overlay === "history"}
          onClose={dismiss}
          viewedVersionId={versionId}
          editable={editable}
          linked
          onDownload={(version) =>
            void downloadKnowledgeVersion(item, version).catch((e: unknown) =>
              toast.add({ type: "error", title: i18n._(problemMessage(e)) }),
            )
          }
          onRestore={onAskRestore}
        />
      ) : null}
      {mounted.has("restore") && restoreTarget ? (
        <RestoreVersionDialog
          item={item}
          version={restoreTarget}
          open={overlay === "restore"}
          onOpenChange={(next) => {
            if (!next) dismiss();
          }}
          onRestored={(restored) => {
            session.openedWith(restored);
            if (versionId !== undefined) {
              void navigate({
                to: "/knowledge/$id",
                params: { id: item.id },
                search: {},
                replace: true,
              });
            }
            onRestored();
          }}
        />
      ) : null}
      {mounted.has("activity") ? (
        <ActivitySheet item={item} open={overlay === "activity"} onClose={dismiss} />
      ) : null}
      {mounted.has("delete") ? (
        <DeleteKnowledgeDialog
          item={item}
          open={overlay === "delete"}
          onOpenChange={(next) => {
            if (!next) close();
          }}
          onDeleted={() => {
            markLeft();
            void navigate({ to: "/knowledge", replace: true }).then(() =>
              forgetKnowledge(queryClient, item.id),
            );
          }}
        />
      ) : null}
    </>
  );
}
