import type { QueryClient } from "@tanstack/react-query";

type Shows = (queryKey: readonly unknown[]) => boolean;

export function createSlowLane(intervalMs: number, shows: Shows) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshedAt = Number.NEGATIVE_INFINITY;
  return {
    schedule(client: QueryClient) {
      if (timer !== undefined) return;
      const wait = refreshedAt + intervalMs - performance.now();
      timer = setTimeout(
        () => {
          timer = undefined;
          refreshedAt = performance.now();
          void client.refetchQueries({
            predicate: (query) => shows(query.queryKey) && query.isStale(),
            type: "active",
          });
        },
        Math.max(0, wait),
      );
    },
    clear() {
      clearTimeout(timer);
      timer = undefined;
      refreshedAt = Number.NEGATIVE_INFINITY;
    },
  };
}
