// Idempotency-Key per submit attempt (UX §8.4, PLAN §3):
// - one key per form content: retries and double clicks while pending reuse it;
// - a new key after success, or as soon as the payload differs (otherwise the API answers 422
//   `idempotency_key_reused`);
// - 409 `idempotency_in_progress` is retried by the QueryClient with the same key.
import { useRef } from "react";

import { createIdempotencyKey } from "@/api/client";

/** Deterministic JSON (sorted object keys) used to compare payloads. */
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
  /** Key for this payload: the same key until the payload changes or `reset()` is called. */
  keyFor: (payload: unknown) => string;
  /** Call after success so the next action gets a fresh key. */
  reset: () => void;
};

/** Low-level holder; prefer useIdempotentAction for submit handlers. */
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

/**
 * Wraps a create/action call that needs an Idempotency-Key:
 *
 *   const createUser = useCreateUser();
 *   const submit = useIdempotentAction((payload: UserCreate, key) =>
 *     createUser.mutateAsync({ data: payload, headers: { "Idempotency-Key": key } }));
 *   // in useForm onSubmit: await submit(value)
 *
 * A second call with the same payload while the first is pending returns the same promise (no
 * second request). After success the key is discarded; after failure it is kept so "Try again"
 * with unchanged input reuses it.
 */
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
