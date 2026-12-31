import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { hasDocument } from "@/features/knowledge/document";
import {
  closeEditorSession,
  rememberOpened,
  type CloseOutcome,
} from "@/features/knowledge/document/document-api";
import { DownloadUnsavedText } from "@/features/knowledge/document/download-unsaved-text";
import { forgetContent } from "@/features/knowledge/document/document-content";
import { isUntitled } from "@/features/knowledge/document/title-text";
import type { DocumentSession } from "@/features/knowledge/document/use-document-session";
import { forgetKnowledge } from "@/features/knowledge/queries";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export type SessionControls = Pick<
  DocumentSession<unknown>,
  "enqueue" | "flush" | "flushOrThrow" | "hasUnsaved" | "latest" | "openedWith"
>;

const LONGEST_WAIT_MS = 1000;
const NOTHING_CLOSED: CloseOutcome = { discarded: false, item: null };

const hasNoText = (item: KnowledgeDetail) => item.status === "draft" && !hasDocument(item);

export const isEmptyDraft = (item: KnowledgeDetail) =>
  item.can_edit && hasNoText(item) && isUntitled(item.title);

export function useEditorClosing(id: string, session: SessionControls) {
  const queryClient = useQueryClient();
  const edited = useRef(false);
  const closing = useRef<Promise<CloseOutcome> | null>(null);

  const close = (): Promise<CloseOutcome> => {
    const now = session.latest();
    if (!isEmptyDraft(now) && (!edited.current || hasNoText(now)))
      return Promise.resolve(NOTHING_CLOSED);
    closing.current ??= session
      .enqueue(() => closeEditorSession(queryClient, id))
      .then((outcome) => {
        if (outcome.item) session.openedWith(outcome.item);
        return outcome;
      });
    return closing.current;
  };

  const markEdited = () => {
    edited.current = true;
    closing.current = null;
  };

  const discardIfEmpty = async () => {
    if (!isEmptyDraft(session.latest())) return;
    await Promise.race([close(), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS))]);
  };

  const forget = () => {
    edited.current = false;
    forgetKnowledge(queryClient, id);
    forgetContent(queryClient, id);
  };

  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (unmountTimer.current !== null) clearTimeout(unmountTimer.current);
    unmountTimer.current = null;
    const onPageHide = () => {
      if (edited.current) void latestClose.current();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      unmountTimer.current = setTimeout(() => {
        void latestClose.current().then(({ discarded }) => {
          if (!discarded) return;
          forgetKnowledge(queryClient, id);
          forgetContent(queryClient, id);
        });
      }, 0);
    };
  }, [queryClient, id]);

  useEffect(() => rememberOpened(queryClient, id), [queryClient, id]);

  return { close, markEdited, discardIfEmpty, forget };
}

export function useLeaving({
  flush,
  finish,
  hasUnsaved,
  discard,
  discardIfEmpty,
  unsentComment,
  showComment,
  failure,
  onDownload,
}: {
  flush: () => Promise<boolean>;
  finish: () => Promise<boolean>;
  hasUnsaved: () => boolean;
  discard: () => void;
  discardIfEmpty: () => Promise<void>;
  unsentComment: boolean;
  showComment: () => void;
  failure: string | null;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  const leaving = useRef(false);

  const blocker = useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (leaving.current) return false;
      if (!(await finish()) || hasUnsaved()) return true;
      if (current.pathname === next.pathname) return false;
      if (unsentComment) return true;
      leaving.current = true;
      await discardIfEmpty();
      return false;
    },
    enableBeforeUnload: () => !leaving.current && (hasUnsaved() || unsentComment),
    withResolver: true,
  });

  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      void latestFlush.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const blocked = blocker.status === "blocked";
  const sameDocument = blocked && blocker.current.pathname === blocker.next.pathname;
  const commentOnly = blocked && !sameDocument && unsentComment && !hasUnsaved();
  const dialog = (
    <ConfirmDialog
      open={blocked}
      onOpenChange={(open) => {
        if (open) return;
        blocker.reset?.();
        if (commentOnly) showComment();
      }}
      title={commentOnly ? t`Leave without sending the comment?` : t`Leave without saving?`}
      description={commentOnly ? undefined : t`Latest changes not saved`}
      cancelLabel={commentOnly ? t`Back to comment` : t`Keep editing`}
      confirmLabel={t`Leave`}
      destructive
      onConfirm={() => {
        discard();
        if (!sameDocument) leaving.current = true;
        blocker.proceed?.();
      }}
    >
      {!commentOnly && failure ? (
        <>
          <p className="text-sm text-destructive">{failure}</p>
          <DownloadUnsavedText onClick={onDownload} />
        </>
      ) : null}
    </ConfirmDialog>
  );

  return {
    dialog,
    markLeft: () => {
      leaving.current = true;
    },
  };
}
