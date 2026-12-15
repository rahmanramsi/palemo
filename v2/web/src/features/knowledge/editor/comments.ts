import { useCallback, useState, type RefObject } from "react";

import type { WordcraftHandle } from "@/features/knowledge/components/wordcraft-editor";

export type EditorPosition = { off: number; path: number[]; story: string };

export type EditorComment = {
  id: number;
  author: string;
  date: string | null;
  text: string;
  resolved: boolean;
  anchor: EditorPosition | null;
  replies: number;
};

type RawComment = {
  id?: unknown;
  parent?: unknown;
  author?: unknown;
  date?: unknown;
  text?: unknown;
  resolved?: unknown;
  anchor?: unknown;
};

function isPosition(value: unknown): value is EditorPosition {
  if (!value || typeof value !== "object") return false;
  const pos = value as Record<string, unknown>;
  return (
    typeof pos["off"] === "number" &&
    Array.isArray(pos["path"]) &&
    pos["path"].every((n) => typeof n === "number") &&
    typeof pos["story"] === "string"
  );
}

export function threadsOf(raw: unknown): EditorComment[] {
  if (!Array.isArray(raw)) return [];
  const replies = new Map<number, number>();
  const threads: EditorComment[] = [];
  for (const entry of raw as RawComment[]) {
    if (typeof entry.id !== "number") continue;
    if (typeof entry.parent === "number") {
      replies.set(entry.parent, (replies.get(entry.parent) ?? 0) + 1);
      continue;
    }
    threads.push({
      id: entry.id,
      author: typeof entry.author === "string" ? entry.author : "",
      date: typeof entry.date === "string" ? entry.date : null,
      text: typeof entry.text === "string" ? entry.text : "",
      resolved: entry.resolved === true,
      anchor: isPosition(entry.anchor) ? entry.anchor : null,
      replies: 0,
    });
  }
  return threads.map((c) => ({ ...c, replies: replies.get(c.id) ?? 0 }));
}

export function useEditorComments(editorRef: RefObject<WordcraftHandle | null>) {
  const [comments, setComments] = useState<EditorComment[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    try {
      setComments(threadsOf(await editor.execute("review.comments")));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [editorRef]);

  const reveal = useCallback(
    async (comment: EditorComment) => {
      const editor = editorRef.current;
      if (!editor) return;
      if (comment.anchor) {
        await editor.execute("caret.set", { pos: comment.anchor }).catch(() => undefined);
      } else {
        await editor.execute("review.nextComment").catch(() => undefined);
      }
      editor.focus();
    },
    [editorRef],
  );

  return { comments, error, load, reveal };
}
