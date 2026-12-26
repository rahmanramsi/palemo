import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import { isApiError } from "@/api/client";
import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { CommentTool } from "@/features/knowledge/canvas/comments/comment-context";
import {
  storeOpenCommentCount,
  threadsOf,
  useCommentActions,
  useDocumentCommentList,
} from "@/features/knowledge/canvas/comments/comment-queries";
import {
  ContentMovedOnError,
  type DocumentPassages,
} from "@/features/knowledge/canvas/comments/document-passages";
import {
  anchorText,
  newGroupId,
  selectedPassage,
  type Passage,
} from "@/features/knowledge/canvas/comments/passages";
import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import type { SessionControls } from "@/features/knowledge/editor/document-screen-parts";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";

const PLACING_ATTEMPTS = 3;

export type CommentDraft = { passage: Passage; groupId: string; text: string };

type EditingSession = SessionControls & {
  discard: () => void;
  onDirtyChange: (dirty: boolean) => void;
};

function mayHaveArrived(error: unknown): boolean {
  return !isApiError(error) || error.status === 0 || error.status >= 500;
}

export function useDocumentComments({
  item,
  session,
  passages,
  editing,
  panelOpen,
  openPanel,
  reopen,
}: {
  item: KnowledgeDetail;
  session: EditingSession;
  passages: DocumentPassages;
  editing: boolean;
  panelOpen: boolean;
  openPanel: () => void;
  reopen: (item: KnowledgeDetail) => void;
}) {
  const queryClient = useQueryClient();
  const [hasMarks, setHasMarks] = useState(false);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [shownThread, setShownThread] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [unsentInPanel, setUnsentInPanel] = useState(false);
  const query = useDocumentCommentList(item.id, hasMarks || panelOpen);
  const { create, remove, refresh, ...actions } = useCommentActions(item.id);
  const loaded = query.data;
  const threads = useMemo(() => (loaded ? threadsOf(loaded.items) : null), [loaded]);
  const groups = useMemo(
    () => new Set(threads?.flatMap(({ comment }) => comment.group_id ?? []) ?? []),
    [threads],
  );

  const groupsInText = useMemo(
    () => (panelOpen && threads && passages.current() ? new Set(passages.marks().keys()) : null),
    [panelOpen, threads, passages],
  );

  const changed = () => session.onDirtyChange(true);

  const threadsLoaded = useEffectEvent(() => {
    if (!loaded || !threads) return;
    const resolvedByGroup = new Map<string, boolean>();
    for (const { comment } of threads) {
      if (comment.group_id !== null) resolvedByGroup.set(comment.group_id, comment.resolved);
    }
    if (passages.setThreads({ askedAt: loaded.askedAt, resolvedByGroup }) && editing) changed();
    storeOpenCommentCount(
      queryClient,
      item.id,
      threads.filter(({ comment }) => !comment.resolved).length,
    );
  });
  useEffect(() => threadsLoaded(), [threads]);

  const refreshComments = useEffectEvent(() => void refresh());
  useEffect(() => {
    if (panelOpen) refreshComments();
  }, [panelOpen]);

  const onEditor = (editor: CanvasEditorInstance | null) => {
    const marked = passages.attach(editor);
    if (!marked) return;
    setHasMarks(true);
    void refresh();
  };

  const showThreadOf = (groupId: string) => {
    const thread = threads?.find(({ comment }) => comment.group_id === groupId);
    if (!thread) return;
    setShownThread(thread.comment.id);
    openPanel();
  };

  const comment = () => {
    const editor = passages.current();
    if (!editor) return;
    const passage = selectedPassage(editor);
    if (passage) {
      setShownThread(null);
      setDraft((before) => ({ passage, groupId: newGroupId(), text: before?.text ?? "" }));
      openPanel();
      return;
    }
    const groupId = passages.commentUnder();
    if (groupId !== null) showThreadOf(groupId);
  };

  const placeAndSave = async ({ passage, groupId }: CommentDraft) => {
    for (let attempt = 1; ; attempt++) {
      passages.place(passage, groupId);
      changed();
      try {
        await session.flushOrThrow();
        return;
      } catch (error) {
        if (!(error instanceof ContentMovedOnError) || attempt === PLACING_ATTEMPTS) {
          passages.unmark(groupId);
          changed();
          throw error;
        }
      }
      session.discard();
      const latest = await fetchLatestKnowledge(queryClient, item.id);
      const opening = passages.nextEditor();
      session.openedWith(latest);
      reopen(latest);
      await opening;
    }
  };

  const arrived = async (groupId: string) => {
    const { data, isError } = await query.refetch();
    if (isError || !data) return false;
    return data.items.some((sent) => sent.group_id === groupId);
  };

  const submitDraft = async (text: string) => {
    if (!draft) return;
    const { passage, groupId } = draft;
    await session.flushOrThrow();
    setPlacing(true);
    passages.setPlacing(true);
    try {
      await placeAndSave(draft);
      try {
        await create({ group_id: groupId, anchor_text: anchorText(passage), text });
      } catch (error) {
        if (!mayHaveArrived(error) || !(await arrived(groupId))) {
          if (mayHaveArrived(error)) passages.waitForAnswer(groupId);
          passages.unmark(groupId);
          changed();
          throw error;
        }
      }
      setHasMarks(true);
      setDraft(null);
    } finally {
      passages.setPlacing(false);
      setPlacing(false);
    }
  };

  const removeComment = async (removed: KnowledgeComment) => {
    await remove(removed);
    if (removed.group_id === null) return;
    passages.forget(removed.group_id);
    if (editing && passages.unmark(removed.group_id)) changed();
  };

  const tool: CommentTool = { groups, comment };

  return {
    query,
    threads,
    draft,
    shownThread,
    placing,
    unsent: unsentInPanel || (draft !== null && draft.text.trim() !== ""),
    reportUnsent: setUnsentInPanel,
    tool,
    onEditor,
    showUnder: (groupIds: readonly string[]) => {
      const groupId = passages.commentUnder(groupIds);
      if (groupId !== null) showThreadOf(groupId);
    },
    showAll: () => {
      setShownThread(null);
      openPanel();
    },
    closed: () => {
      setDraft((now) => (now && now.text.trim() !== "" ? now : null));
      setShownThread(null);
    },
    changeDraft: (text: string) => setDraft((now) => now && { ...now, text }),
    dropDraft: () => setDraft(null),
    submitDraft,
    groupsInText,
    actions: { ...actions, remove: removeComment },
  };
}

export type DocumentComments = ReturnType<typeof useDocumentComments>;
