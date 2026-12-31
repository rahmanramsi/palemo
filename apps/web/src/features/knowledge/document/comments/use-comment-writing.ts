import { useState } from "react";

import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";

type Texts = Readonly<Record<string, string>>;

function without(texts: Texts, id: string): Texts {
  const { [id]: _, ...rest } = texts;
  return rest;
}

export function useCommentWriting({ threads, draft }: DocumentComments) {
  const [replies, setReplies] = useState<Texts>({});
  const [edits, setEdits] = useState<Texts>({});
  const [replying, setReplying] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<KnowledgeComment | null>(null);

  const replyWaits = (threadId: string) => (replies[threadId] ?? "").trim() !== "";
  const editWaits = ({ id, text }: KnowledgeComment) =>
    edits[id] !== undefined && edits[id].trim() !== text.trim();
  const unsent =
    (draft !== null && draft.text.trim() !== "") ||
    (threads ?? []).some(
      ({ comment, replies: answers }) =>
        replyWaits(comment.id) || [comment, ...answers].some(editWaits),
    );

  return {
    unsent,
    replyOpen: (threadId: string) => replying === threadId || replyWaits(threadId),
    replyText: (threadId: string) => replies[threadId] ?? "",
    startReply: setReplying,
    writeReply: (threadId: string, text: string) =>
      setReplies((all) => ({ ...all, [threadId]: text })),
    endReply: (threadId: string) => {
      setReplies((all) => without(all, threadId));
      setReplying(null);
    },
    editOpen: (comment: KnowledgeComment) => editing === comment.id || editWaits(comment),
    editText: (comment: KnowledgeComment) => edits[comment.id] ?? comment.text,
    startEdit: (comment: KnowledgeComment) => setEditing(comment.id),
    writeEdit: (id: string, text: string) => setEdits((all) => ({ ...all, [id]: text })),
    endEdit: (id: string) => {
      setEdits((all) => without(all, id));
      setEditing(null);
    },
    deleting,
    askDelete: setDeleting,
  };
}

export type CommentWriting = ReturnType<typeof useCommentWriting>;
