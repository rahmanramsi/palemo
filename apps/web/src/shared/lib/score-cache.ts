import type { QueryClient } from "@tanstack/react-query";

const DASHBOARD = "/api/v1/dashboard/";
const PERSON_SCORE = /^\/api\/v1\/people\/[^/]+\/score$/;

export function showsScores(queryKey: readonly unknown[]): boolean {
  const path = queryKey[0];
  return typeof path === "string" && (path.startsWith(DASHBOARD) || PERSON_SCORE.test(path));
}

export function refreshScoresInBackground(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ predicate: (query) => showsScores(query.queryKey) });
}

export function markScoresStale(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({
    predicate: (query) => showsScores(query.queryKey),
    refetchType: "none",
  });
}
