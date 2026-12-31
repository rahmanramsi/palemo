import type { Editor } from "@tiptap/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";

import { isConflictError, isPreconditionRequiredError, isProblem } from "@/api/client";
import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import {
  anchorText,
  marksToRemove,
  newCommentId,
} from "@/features/knowledge/document/comments/comment-ids";
import {
  cardOf,
  cardOfMark,
  focusWhenShown,
} from "@/features/knowledge/document/comments/comment-focus";
import {
  storeOpenCommentCount,
  threadsOf,
  useCommentActions,
  useDocumentCommentList,
} from "@/features/knowledge/document/comments/comment-queries";
import { markedRange } from "@/features/knowledge/document/comments/marked-range";
import {
  cancelDraft,
  commentIds,
  commitDraft,
  draftPassage,
  placeWaitingComments,
  removeComment,
  setHiddenComments,
  setShownComment,
  setWaitingComments,
  startDraft,
} from "@/features/knowledge/document/editor";
import { mayHaveArrived } from "@/features/knowledge/document/save-failure";
import type { DocumentSession } from "@/features/knowledge/document/use-document-session";

const PLACING_ATTEMPTS = 3;
const COMPOSITION_ENDS_MS = 40;

export class PassageChangedError extends Error {}

export class ContentMovedOnError extends Error {}

export type CommentDraft = { id: string; anchor: string; text: string };

type Session = Pick<DocumentSession<unknown>, "flushOrThrow" | "onDirtyChange">;

const movedOn = (error: unknown) =>
  error instanceof ContentMovedOnError ||
  isConflictError(error) ||
  isPreconditionRequiredError(error);

export function useDocumentComments({
  item,
  editor,
  editable,
  typing,
  panelOpen,
  session,
  placingRef,
  loadLatest,
}: {
  item: KnowledgeDetail;
  editor: Editor | null;
  editable: boolean;
  typing: boolean;
  panelOpen: boolean;
  session: Session;
  placingRef: RefObject<boolean>;
  loadLatest: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set());
  const [openedAt] = useState(() => Date.now());
  const deleted = useRef(new Set<string>());
  const wanted = panelOpen || marks.size > 0 || item.open_comment_count > 0;
  const query = useDocumentCommentList(item.id, wanted);
  const { create, remove, ...actions } = useCommentActions(item.id);
  const loaded = query.data;
  const threads = useMemo(() => (loaded ? threadsOf(loaded.items) : null), [loaded]);
  const known = useMemo(
    () =>
      loaded && threads
        ? {
            askedAt: loaded.askedAt,
            ids: new Set(threads.flatMap(({ comment }) => comment.group_id ?? [])),
          }
        : null,
    [loaded, threads],
  );

  const readMarks = useEffectEvent(() => {
    const now = editor && !editor.isDestroyed ? commentIds(editor) : new Set<string>();
    setMarks((before) =>
      before.size === now.size && [...now].every((id) => before.has(id)) ? before : now,
    );
  });
  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) return;
      clearTimeout(timer);
      timer = setTimeout(readMarks, 300);
    };
    const first = setTimeout(readMarks, 0);
    editor.on("transaction", later);
    return () => {
      clearTimeout(first);
      clearTimeout(timer);
      editor.off("transaction", later);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !threads) return;
    setWaitingComments(
      editor,
      threads.flatMap(({ comment: { group_id: id, passage } }) =>
        id !== null && passage !== null && !deleted.current.has(id) ? [{ id, passage }] : [],
      ),
    );
  }, [editor, threads]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const { dom } = editor.view;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const placeSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => placeWaitingComments(editor), COMPOSITION_ENDS_MS);
    };
    dom.addEventListener("compositionend", placeSoon);
    return () => {
      clearTimeout(timer);
      dom.removeEventListener("compositionend", placeSoon);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const open = new Set(
      threads?.flatMap(({ comment }) => (comment.resolved ? [] : (comment.group_id ?? []))) ?? [],
    );
    setHiddenComments(
      editor,
      [...marks].filter((id) => !open.has(id)),
    );
  }, [editor, marks, threads]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) setShownComment(editor, shown);
  }, [editor, shown]);

  const openCount = threads?.filter(({ comment }) => !comment.resolved).length;
  useEffect(() => {
    if (openCount !== undefined) storeOpenCommentCount(queryClient, item.id, openCount);
  }, [openCount, queryClient, item.id]);

  const tidyMarks = () => {
    if (!editor || editor.isDestroyed) return;
    const extra = marksToRemove(
      commentIds(editor),
      known,
      deleted.current,
      openedAt,
      draft?.id ?? null,
    );
    for (const id of extra) removeComment(editor, id);
  };

  const begin = (): boolean => {
    if (!editor) return false;
    const started = startDraft(editor);
    const anchor = started ? anchorText(started.anchor) : "";
    if (!anchor) {
      if (started) cancelDraft(editor);
      return false;
    }
    setShown(null);
    setDraft((before) => ({ id: newCommentId(), anchor, text: before?.text ?? "" }));
    return true;
  };

  const dropDraft = () => {
    if (editor && !editor.isDestroyed) cancelDraft(editor);
    setDraft(null);
  };

  const backToDraft = (id: string) => {
    if (!editor || editor.isDestroyed) return;
    const range = markedRange(editor.state.doc, id);
    removeComment(editor, id);
    if (!range) return;
    const before = editor.state.selection.getBookmark();
    editor.commands.setTextSelection(range);
    startDraft(editor);
    editor.view.dispatch(editor.state.tr.setSelection(before.resolve(editor.state.doc)));
  };

  const placeAndSave = async (id: string) => {
    if (!editor) throw new PassageChangedError();
    for (let attempt = 1; ; attempt++) {
      const before = editor.state.doc;
      if (!commitDraft(editor, id)) throw new PassageChangedError();
      session.onDirtyChange(true);
      try {
        await session.flushOrThrow();
        return;
      } catch (error) {
        backToDraft(id);
        session.onDirtyChange(true);
        const typedMeanwhile = !editor.state.doc.eq(before);
        if (!movedOn(error) || typedMeanwhile || attempt === PLACING_ATTEMPTS) throw error;
      }
      await loadLatest();
    }
  };

  const arrived = async (id: string) => {
    const { data, isError } = await query.refetch();
    return !isError && data !== undefined && data.items.some((sent) => sent.group_id === id);
  };

  const createHere = async (id: string, anchor: string, text: string) => {
    if (!editor) return;
    for (let attempt = 1; ; attempt++) {
      const passage = draftPassage(editor);
      if (!passage) throw new PassageChangedError();
      try {
        await create({ group_id: id, anchor_text: anchor, text, passage });
        return;
      } catch (error) {
        if (mayHaveArrived(error) && (await arrived(id))) return;
        if (!isProblem(error, "comment_passage_missing") || attempt === PLACING_ATTEMPTS)
          throw error;
      }
      await loadLatest();
    }
  };

  const submitDraft = async (text: string) => {
    if (!draft || !editor) return;
    const { id, anchor } = draft;
    await session.flushOrThrow();
    if (!typing) {
      await createHere(id, anchor, text);
      dropDraft();
      setShown(id);
      return;
    }
    placingRef.current = true;
    try {
      await placeAndSave(id);
      try {
        await create({ group_id: id, anchor_text: anchor, text });
      } catch (error) {
        if (!mayHaveArrived(error) || !(await arrived(id))) {
          backToDraft(id);
          session.onDirtyChange(true);
          throw error;
        }
      }
      setDraft(null);
      setShown(id);
      readMarksNow();
    } finally {
      placingRef.current = false;
    }
  };

  const textOrSheet = () =>
    document.querySelector<HTMLElement>('[data-slot="sheet-content"]') ??
    (editor && !editor.isDestroyed ? editor.view.dom : null);
  const placeWithoutCard = () => {
    if (editor && !editor.isDestroyed) editor.commands.setTextSelection(editor.state.selection.to);
    return textOrSheet();
  };
  const focusLater = (find: () => HTMLElement | null) => {
    requestAnimationFrame(() => find()?.focus({ preventScroll: true }));
  };

  const readMarksNow = () => {
    if (editor && !editor.isDestroyed) setMarks(commentIds(editor));
  };

  const removeThreadOrReply = async (comment: KnowledgeComment) => {
    await remove(comment);
    const id = comment.group_id;
    if (id === null) return;
    deleted.current.add(id);
    if (!editor || editor.isDestroyed || !commentIds(editor).has(id)) return;
    const isInText = editable && comment.passage === null;
    removeComment(editor, id, { silent: !isInText });
    if (isInText) session.onDirtyChange(true);
  };

  return {
    query,
    threads,
    marks,
    editorReady: editor !== null,
    openCount: openCount ?? item.open_comment_count,
    draft,
    shown,
    show: setShown,
    begin,
    changeDraft: (text: string) => setDraft((now) => now && { ...now, text }),
    dropDraft,
    submitDraft,
    tidyMarks,
    placeWithoutCard,
    focusText: () => focusLater(textOrSheet),
    leaveCard: () => focusLater(placeWithoutCard),
    focusCard: (id: string) => focusWhenShown(() => cardOf(id), placeWithoutCard),
    focusCardOfMark: (id: string) => focusWhenShown(() => cardOfMark(id), placeWithoutCard),
    actions: { ...actions, remove: removeThreadOrReply },
  };
}

export type DocumentComments = ReturnType<typeof useDocumentComments>;
