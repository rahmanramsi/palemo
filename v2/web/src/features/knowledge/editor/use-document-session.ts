import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { isConflictError, isProblem } from "@/api/client";
import { getGetKnowledgeQueryKey } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";

export const AUTOSAVE_DELAY_MS = 2000;

export type SaveState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "failed"; error: unknown };

export type DocumentConflict<T> = { content: T };

type SavedItem = Pick<KnowledgeDetail, "id" | "version">;

export type DocumentTransport<T> = {
  read: () => Promise<T> | null;
  send: (item: SavedItem, content: T) => Promise<KnowledgeDetail>;
};

function isStale(error: unknown): boolean {
  return isConflictError(error) || isProblem(error, "precondition_required", 428);
}

export function contentMark(item: Pick<KnowledgeDetail, "document" | "working_copy">): string {
  return item.working_copy?.sha256 ?? item.document?.sha256 ?? "";
}

export function useDocumentSession<T>(item: KnowledgeDetail, transport: DocumentTransport<T>) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [conflict, setConflict] = useState<DocumentConflict<T> | null>(null);
  const dirty = useRef(false);
  const unsent = useRef<{ content: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const flushing = useRef<Promise<boolean> | null>(null);
  const blocked = useRef(false);
  const reads = useRef(0);
  const reading = useRef(false);
  const lastError = useRef<unknown>(null);
  const base = useRef(item);
  const via = useRef(transport);

  useEffect(() => {
    via.current = transport;
  });

  const fail = useCallback((error: unknown) => {
    lastError.current = error;
    setState({ kind: "failed", error });
  }, []);

  const latest = useCallback(
    (): KnowledgeDetail =>
      queryClient.getQueryData<KnowledgeDetail>(getGetKnowledgeQueryKey(item.id)) ?? item,
    [queryClient, item],
  );

  const openedWith = useCallback((opened: KnowledgeDetail) => {
    base.current = opened;
  }, []);

  const versionOfOpenContent = useCallback((): SavedItem => {
    const current = latest();
    if (contentMark(current) === contentMark(base.current)) base.current = current;
    return base.current;
  }, [latest]);

  const enqueue = useCallback(<R>(task: () => Promise<R>): Promise<R> => {
    const next = queue.current.then(task, task);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const send = useCallback(
    async (content: T): Promise<KnowledgeDetail> => {
      const target = versionOfOpenContent();
      try {
        return await via.current.send(target, content);
      } catch (error) {
        if (!isStale(error)) throw error;
        const now = await fetchLatestKnowledge(queryClient, target.id).catch(() => null);
        const opened = contentMark(base.current);
        const sameContent = now !== null && opened !== "" && contentMark(now) === opened;
        if (!sameContent || now.version === target.version) throw error;
        base.current = now;
        return via.current.send(now, content);
      }
    },
    [queryClient, versionOfOpenContent],
  );

  const upload = useCallback(
    (pending: { content: T }) =>
      enqueue(async () => {
        unsent.current = pending;
        setState({ kind: "saving" });
        const { content } = pending;
        try {
          base.current = await send(content);
          if (unsent.current === pending) unsent.current = null;
          setState(dirty.current ? { kind: "pending" } : { kind: "saved", at: Date.now() });
          return true;
        } catch (error) {
          if (isStale(error)) {
            blocked.current = true;
            setConflict({ content });
          }
          fail(error);
          return false;
        }
      }),
    [enqueue, send, fail],
  );

  const readAndUpload = useCallback(async (): Promise<boolean> => {
    if (blocked.current) return false;
    if (dirty.current) {
      const contentRead = via.current.read();
      if (contentRead) {
        dirty.current = false;
        const read = ++reads.current;
        reading.current = true;
        let content: T;
        try {
          content = await contentRead;
        } catch (error) {
          if (read !== reads.current) return flushing.current ?? true;
          reading.current = false;
          dirty.current = true;
          fail(error);
          return false;
        }
        if (read !== reads.current) return flushing.current ?? true;
        const pending = { content };
        unsent.current = pending;
        reading.current = false;
        return upload(pending);
      }
    }
    if (unsent.current) return upload(unsent.current);
    await queue.current;
    return true;
  }, [upload, fail]);

  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current && flushing.current) return flushing.current;
    const run = readAndUpload().finally(() => {
      if (flushing.current === run) flushing.current = null;
    });
    flushing.current = run;
    return run;
  }, [readAndUpload]);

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
      try {
        base.current = await fetchLatestKnowledge(queryClient, item.id);
      } catch (error) {
        fail(error);
        return;
      }
      blocked.current = false;
      setConflict(null);
      await upload(pending);
    },
    [conflict, queryClient, item.id, upload, fail],
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const onOnline = () => {
      if (dirty.current || unsent.current) void flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [flush]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const discard = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    reads.current++;
    reading.current = false;
    flushing.current = null;
    dirty.current = false;
    unsent.current = null;
    blocked.current = false;
    setState({ kind: "idle" });
  }, []);

  const hasUnsaved = () =>
    dirty.current || reading.current || unsent.current !== null || blocked.current;

  const flushOrThrow = async () => {
    if (!(await flush()) && hasUnsaved()) throw lastError.current;
  };

  return {
    state,
    conflict,
    flush,
    flushOrThrow,
    enqueue,
    latest,
    openedWith,
    discard,
    hasUnsaved,
    onDirtyChange,
    resolveConflict,
  };
}

export type DocumentSession<T> = ReturnType<typeof useDocumentSession<T>>;
