import { useEffect, useEffectEvent, useRef } from "react";

import { useActiveDivisionId } from "@/app/active-division";
import { projectsRoute } from "@/features/projects/queries";
import { useListSearch } from "@/shared/data-table/use-list-search";

export function useProjectsFollowActiveDivision() {
  const { division } = projectsRoute.useSearch();
  const activeId = useActiveDivisionId();
  const list = useListSearch();
  const seen = useRef(activeId);
  const showActive = useEffectEvent(() => {
    if (division) list.setFilters({ division: undefined }, { replace: true });
  });
  useEffect(() => {
    if (seen.current === activeId) return;
    seen.current = activeId;
    showActive();
  }, [activeId]);
}
