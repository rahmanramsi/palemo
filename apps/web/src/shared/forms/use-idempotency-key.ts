import { useRef } from "react";

import { createIdempotencyKey } from "@/api/client";

function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0,
        ),
      );
    }
    return v;
  });
}

export type IdempotencyKey = {
  keyFor: (payload: unknown) => string;
  reset: () => void;
};

export function useIdempotencyKey(): IdempotencyKey {
  const ref = useRef<{ key: string; print: string } | null>(null);
  return {
    keyFor: (payload) => {
      const print = fingerprint(payload);
      if (ref.current?.print !== print) ref.current = { key: createIdempotencyKey(), print };
      return ref.current.key;
    },
    reset: () => {
      ref.current = null;
    },
  };
}

export function useIdempotentAction<TPayload, TResult>(
  action: (payload: TPayload, idempotencyKey: string) => Promise<TResult>,
): (payload: TPayload) => Promise<TResult> {
  const keys = useIdempotencyKey();
  const inflight = useRef<{ key: string; promise: Promise<TResult> } | null>(null);

  return (payload) => {
    const key = keys.keyFor(payload);
    if (inflight.current?.key === key) return inflight.current.promise;
    const promise = action(payload, key).then((result) => {
      keys.reset();
      return result;
    });
    const entry = { key, promise };
    inflight.current = entry;
    const clear = () => {
      if (inflight.current === entry) inflight.current = null;
    };
    promise.then(clear, clear);
    return promise;
  };
}
