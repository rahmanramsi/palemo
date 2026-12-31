import { useRouter, useRouterState } from "@tanstack/react-router";

import { goalHrefSearch } from "@/features/objectives/goals/goal-row-parts";

export function useHrefTemplate(): string {
  const router = useRouter();
  const location = useRouterState({ select: (state) => state.location });
  return router.buildLocation({
    to: location.pathname,
    search: goalHrefSearch(location.search) as never,
  }).href;
}
