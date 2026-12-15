import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { isConflictError, isProblem } from "@/api/client";
import { getGetKnowledgeQueryKey } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { SavedFile, WordcraftHandle } from "@/features/knowledge/components/wordcraft-editor";
import { autosaveDocument } from "@/features/knowledge/editor/api";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";

export const AUTOSAVE_DELAY_MS = 2000;

export type SaveState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "failed"; error: unknown };

export type DocumentConflict = { file: SavedFile };

function isStale(error: unknown): boolean {
  return isConflictError(error) || isProblem(error, "precondition_required", 428);
}

export type PrepareUpload = (bytes: Blob) => Promise<Blob>;

export function useDocumentSession(
  item: KnowledgeDetail,
  editor: RefObject<WordcraftHandle | null>,
  prepareUpload?: PrepareUpload,
) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [conflict, setConflict] = useState<DocumentConflict | null>(null);
  const dirty = useRef(false);
  const unsent = useRef<SavedFile | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const blocked = useRef(false);

  const latest = useCallback(
    (): KnowledgeDetail =>
      queryClient.getQueryData<KnowledgeDetail>(getGetKnowledgeQueryKey(item.id)) ?? item,
    [queryClient, item],
  );

  const enqueue = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(task, task);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const upload = useCallback(
    (file: SavedFile) =>
      enqueue(async () => {
        unsent.current = file;
        setState({ kind: "saving" });
        let bytes = file.bytes;
        try {
          if (prepareUpload) bytes = await prepareUpload(file.bytes);
          await autosaveDocument(queryClient, latest(), bytes);
          if (unsent.current === file) unsent.current = null;
          setState(dirty.current ? { kind: "pending" } : { kind: "saved", at: Date.now() });
          return true;
        } catch (error) {
          if (isStale(error)) {
            blocked.current = true;
            setConflict({ file: { ...file, bytes } });
          }
          setState({ kind: "failed", error });
          return false;
        }
      }),
    [enqueue, queryClient, latest, prepareUpload],
  );

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (blocked.current) return false;
    if (dirty.current && editor.current) {
      dirty.current = false;
      let file: SavedFile;
      try {
        file = await editor.current.requestSave();
      } catch (error) {
        dirty.current = true;
        setState({ kind: "failed", error });
        return false;
      }
      return upload(file);
    }
    if (unsent.current) return upload(unsent.current);
    await queue.current;
    return true;
  }, [editor, upload]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (dirty.current) void flush();
    }, AUTOSAVE_DELAY_MS);
  }, [flush]);

  const onDirtyChange = useCallback(
    (next: boolean) => {
      dirty.current = next;
      if (next) {
        setState((s) => (s.kind === "saving" ? s : { kind: "pending" }));
        schedule();
      }
    },
    [schedule],
  );

  const onActivity = useCallback(() => {
    if (dirty.current || timer.current) schedule();
  }, [schedule]);

  const onEditorSave = useCallback(
    (file: SavedFile) => {
      dirty.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!blocked.current) void upload(file);
    },
    [upload],
  );

  const resolveConflict = useCallback(
    async (overwrite: boolean) => {
      const pending = conflict;
      if (!pending) return;
      if (!overwrite) {
        blocked.current = false;
        unsent.current = null;
        setConflict(null);
        setState({ kind: "idle" });
        return;
      }
      await fetchLatestKnowledge(queryClient, item.id);
      blocked.current = false;
      setConflict(null);
      await upload(pending.file);
    },
    [conflict, queryClient, item.id, upload],
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [flush]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const hasUnsaved = () => dirty.current || unsent.current !== null || blocked.current;

  return {
    state,
    conflict,
    flush,
    enqueue,
    latest,
    hasUnsaved,
    onDirtyChange,
    onActivity,
    onEditorSave,
    resolveConflict,
  };
}

export type DocumentSession = ReturnType<typeof useDocumentSession>;
