import { useCallback, useEffect, useRef, useState } from "react";

import { createIdempotencyKey } from "@/api/request-helpers";
import {
  isAbortError,
  precheckUpload,
  uploadFile,
  uploadUrl,
  type UploadIssue,
  type UploadRules,
} from "@/shared/lib/upload";

export type UploadError = { issue: UploadIssue } | { problem: unknown };

export type UploadEntry = {
  id: string;
  name: string;
  size: number;
  status: "queued" | "uploading" | "failed";
  percent: number;
  error: UploadError | null;
};

type QueueItem = UploadEntry & { file: File; key: string; controller: AbortController | null };

export type UploadQueue = {
  entries: readonly UploadEntry[];
  pending: number;
  add: (files: Iterable<File>, rules: UploadRules, capacity: number) => void;
  run: (baseUrl: string) => Promise<number>;
  retry: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
};

function publicEntry({ file: _f, key: _k, controller: _c, ...entry }: QueueItem): UploadEntry {
  return entry;
}

export function useUploadQueue<T>(onUploaded: (result: T) => void | Promise<unknown>): UploadQueue {
  const [entries, setEntries] = useState<readonly UploadEntry[]>([]);
  const items = useRef<QueueItem[]>([]);
  const running = useRef<Promise<number> | null>(null);
  const baseRef = useRef<string | null>(null);
  const uploadedRef = useRef(onUploaded);
  useEffect(() => {
    uploadedRef.current = onUploaded;
  });

  const publish = useCallback(() => setEntries(items.current.map(publicEntry)), []);
  const patch = useCallback(
    (id: string, change: Partial<QueueItem>) => {
      items.current = items.current.map((item) => (item.id === id ? { ...item, ...change } : item));
      publish();
    },
    [publish],
  );
  const drop = useCallback(
    (id: string) => {
      items.current = items.current.filter((item) => item.id !== id);
      publish();
    },
    [publish],
  );

  useEffect(
    () => () => {
      for (const item of items.current) item.controller?.abort();
      items.current = [];
    },
    [],
  );

  const process = useCallback(async (): Promise<number> => {
    for (;;) {
      const base = baseRef.current;
      const next = items.current.find((item) => item.status === "queued");
      if (!next || base === null) break;
      const controller = new AbortController();
      patch(next.id, { status: "uploading", percent: 0, error: null, controller });
      try {
        const result = await uploadFile<T>({
          url: uploadUrl(base, next.name),
          file: next.file,
          idempotencyKey: next.key,
          signal: controller.signal,
          onProgress: ({ loaded, total }) => {
            const percent = total > 0 ? Math.floor((loaded * 100) / total) : 0;
            const current = items.current.find((item) => item.id === next.id);
            if (current && current.percent !== percent) patch(next.id, { percent });
          },
        });
        patch(next.id, { percent: 100, controller: null });
        await Promise.resolve(uploadedRef.current(result)).catch(() => undefined);
        drop(next.id);
      } catch (error) {
        if (isAbortError(error)) {
          drop(next.id);
          continue;
        }
        patch(next.id, { status: "failed", controller: null, error: { problem: error } });
      }
    }
    return items.current.filter((item) => item.status === "failed").length;
  }, [patch, drop]);

  const run = useCallback(
    (baseUrl: string): Promise<number> => {
      baseRef.current = baseUrl;
      const chained = (running.current ?? Promise.resolve(0)).then(() => process());
      running.current = chained;
      void chained.finally(() => {
        if (running.current === chained) running.current = null;
      });
      return chained;
    },
    [process],
  );

  const add = useCallback(
    (files: Iterable<File>, rules: UploadRules, capacity: number) => {
      let room = capacity - items.current.filter((item) => item.status !== "failed").length;
      const added: QueueItem[] = [];
      for (const file of files) {
        const issue: UploadIssue | null =
          precheckUpload(file, rules) ?? (room <= 0 ? { kind: "limit" } : null);
        if (!issue) room--;
        added.push({
          id: createIdempotencyKey(),
          key: createIdempotencyKey(),
          file,
          name: file.name,
          size: file.size,
          status: issue ? "failed" : "queued",
          percent: 0,
          error: issue ? { issue } : null,
          controller: null,
        });
      }
      items.current = [...items.current, ...added];
      publish();
    },
    [publish],
  );

  const retry = useCallback(
    (id: string) => {
      const item = items.current.find((entry) => entry.id === id);
      if (!item || item.status !== "failed" || (item.error && "issue" in item.error)) return;
      patch(id, { status: "queued", error: null });
      if (baseRef.current !== null) void run(baseRef.current);
    },
    [patch, run],
  );

  const remove = useCallback(
    (id: string) => {
      const item = items.current.find((entry) => entry.id === id);
      if (item?.controller) {
        item.controller.abort();
        return;
      }
      drop(id);
    },
    [drop],
  );

  const clear = useCallback(() => {
    for (const item of items.current) item.controller?.abort();
    items.current = [];
    publish();
  }, [publish]);

  return {
    entries,
    pending: entries.filter((entry) => entry.status !== "failed").length,
    add,
    run,
    retry,
    remove,
    clear,
  };
}
