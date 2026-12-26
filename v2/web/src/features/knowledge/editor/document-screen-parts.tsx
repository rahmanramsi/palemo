import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker, useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { HistoryIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersionDetail } from "@/api/generated/model/knowledgeDocumentVersionDetail";
import { listPathOfOrigin } from "@/app/navigation-origin";
import { Button } from "@/components/ui/button";
import {
  closeEditorSession,
  rememberOpened,
  type CloseOutcome,
} from "@/features/knowledge/editor/api";
import type { DocumentSession } from "@/features/knowledge/editor/use-document-session";
import { forgetKnowledge, knowledgeDocumentRoute } from "@/features/knowledge/queries";
import { useFormat } from "@/shared/lib/format";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export type SessionControls = Pick<
  DocumentSession<unknown>,
  "enqueue" | "flush" | "flushOrThrow" | "hasUnsaved" | "latest" | "openedWith"
>;

const OPEN_OVERLAY =
  '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"], [role="menu"], [role="alertdialog"], [role="listbox"]';

function LeaveDialog({
  open,
  commentOnly,
  onStay,
  onLeave,
}: {
  open: boolean;
  commentOnly: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const { t } = useLingui();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onStay();
      }}
      title={commentOnly ? t`Leave without sending the comment?` : t`Leave without saving?`}
      description={commentOnly ? undefined : t`Latest changes aren’t saved yet.`}
      cancelLabel={commentOnly ? t`Back to comment` : t`Keep editing`}
      confirmLabel={t`Leave`}
      destructive
      onConfirm={onLeave}
    />
  );
}

function useSessionLifetime(
  item: KnowledgeDetail,
  session: SessionControls,
  edited: RefObject<boolean>,
) {
  const queryClient = useQueryClient();
  const closed = useRef<Promise<CloseOutcome> | null>(null);
  const id = item.id;
  const close = useCallback(() => {
    if (!edited.current) return Promise.resolve<CloseOutcome>({ discarded: false, item: null });
    closed.current ??= session
      .enqueue(() => Promise.resolve())
      .then(() => closeEditorSession(queryClient, id))
      .then((outcome) => {
        if (outcome.item) session.openedWith(outcome.item);
        return outcome;
      });
    return closed.current;
  }, [session, queryClient, id, edited]);

  useEffect(() => {
    rememberOpened(queryClient, id);
  }, [queryClient, id]);

  const closeRef = useRef(close);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (unmountTimer.current !== null) clearTimeout(unmountTimer.current);
    unmountTimer.current = null;
    const onPageHide = () => void closeRef.current();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      unmountTimer.current = setTimeout(() => void closeRef.current(), 0);
    };
  }, []);

  return { close };
}

export function useLeaving({
  item,
  session,
  editingRef,
  edited,
  unsentComment,
}: {
  item: KnowledgeDetail;
  session: SessionControls;
  editingRef: RefObject<boolean>;
  edited: RefObject<boolean>;
  unsentComment?: { waiting: boolean; show: () => void };
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const queryClient = useQueryClient();
  const { from } = knowledgeDocumentRoute.useSearch();
  const { close } = useSessionLifetime(item, session, edited);
  const [askLeave, setAskLeave] = useState(false);
  const leaving = useRef(false);
  const commentWaits = unsentComment?.waiting === true;

  const flushIfEditing = () =>
    editingRef.current ? session.flush() : Promise.resolve(true as boolean);

  const goBack = async () => {
    leaving.current = true;
    const outcome = await close();
    if (outcome.discarded) {
      await navigate({ to: "/knowledge", replace: true });
      forgetKnowledge(queryClient, item.id);
      return;
    }
    if (canGoBack) router.history.back();
    else
      await router.navigate({ href: from ? listPathOfOrigin(from) : "/knowledge", replace: true });
  };

  const back = async () => {
    if (leaving.current) return;
    const saved = await flushIfEditing();
    if ((!saved && session.hasUnsaved()) || commentWaits) {
      setAskLeave(true);
      return;
    }
    await goBack();
  };

  const blocker = useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (leaving.current) return false;
      const sameDocument = current.pathname === next.pathname;
      const saved = await flushIfEditing();
      if (saved || !session.hasUnsaved()) {
        if (commentWaits && !sameDocument) return true;
        if (!sameDocument) {
          leaving.current = true;
          void close();
        }
        return false;
      }
      return true;
    },
    enableBeforeUnload: () => !leaving.current && (session.hasUnsaved() || commentWaits),
    withResolver: true,
  });

  const backRef = useRef(back);
  const flushRef = useRef(flushIfEditing);
  useEffect(() => {
    backRef.current = back;
    flushRef.current = flushIfEditing;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flushRef.current();
        return;
      }
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(OPEN_OVERLAY)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea:not(.ce-inputarea), [contenteditable]")) return;
      event.preventDefault();
      void backRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const markLeft = () => {
    leaving.current = true;
  };

  const commentOnly = commentWaits && !session.hasUnsaved();
  const dialog = (
    <LeaveDialog
      open={askLeave || blocker.status === "blocked"}
      commentOnly={commentOnly}
      onStay={() => {
        setAskLeave(false);
        blocker.reset?.();
        if (commentOnly) unsentComment?.show();
      }}
      onLeave={() => {
        setAskLeave(false);
        leaving.current = true;
        void close();
        if (blocker.status === "blocked") blocker.proceed();
        else void goBack();
      }}
    />
  );

  return { back, flushIfEditing, markLeft, dialog };
}

export function VersionBanner({
  item,
  version,
  onRestore,
}: {
  item: KnowledgeDetail;
  version: KnowledgeDocumentVersionDetail | undefined;
  onRestore: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const number = version?.number;
  const by = version?.created_by.name;
  const date = version ? format.timestampDate(version.created_at) : undefined;
  return (
    <div
      data-slot="version-banner"
      className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-3 py-2 text-sm text-muted-foreground"
    >
      <HistoryIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="font-medium text-foreground">
        {number === undefined ? t`Older version` : t`Version ${number}`}
        {version?.name ? ` · ${version.name}` : ""}
      </span>
      {by !== undefined && date !== undefined ? <span>{t`Saved ${date} by ${by}`}</span> : null}
      <Link
        to="/knowledge/$id"
        params={{ id: item.id }}
        search={{}}
        replace
        className="inline-flex min-h-6 items-center font-medium text-foreground underline underline-offset-4 pointer-coarse:min-h-11"
      >
        {t`Back to current version`}
      </Link>
      {onRestore && number !== undefined ? (
        <Button
          type="button"
          size="sm"
          className="ms-auto pointer-coarse:h-11"
          aria-disabled={version?.is_current || undefined}
          onClick={onRestore}
        >
          <HistoryIcon aria-hidden="true" data-icon="inline-start" />
          {t`Restore version ${number}`}
        </Button>
      ) : null}
    </div>
  );
}
