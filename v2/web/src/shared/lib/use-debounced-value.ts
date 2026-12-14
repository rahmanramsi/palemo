import { useEffect, useState } from "react";

/** Search debounce per spec 05 (200–350 ms) and UX §9.2. */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * `value` after it has stopped changing for `delayMs` (default 300 ms). Use for search inputs that
 * feed a query key, so typing does not send one request per keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs: number = SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
