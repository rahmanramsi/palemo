import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type RefObject } from "react";

import { addedToListFrom, type AddedToList } from "@/features/objectives/list-return";

function rowOf(list: HTMLElement | null, { objectiveId, kpiId }: AddedToList) {
  return list?.querySelector<HTMLElement>(
    kpiId ? `[data-kpi-row="${kpiId}"]` : `[data-objective-row="${objectiveId}"]`,
  );
}

export function useAddedRow(
  listRef: RefObject<HTMLElement | null>,
  onArrive: (objectiveId: string) => void,
): AddedToList | null {
  const navigate = useNavigate();
  const incoming = useRouterState({ select: (s) => s.location.state.divisionListAdded });
  const [seen, setSeen] = useState<unknown>(undefined);
  const [added, setAdded] = useState<AddedToList | null>(null);
  const shown = useRef<AddedToList | null>(null);

  if (incoming !== undefined && incoming !== seen) {
    const next = addedToListFrom({ divisionListAdded: incoming });
    setSeen(incoming);
    setAdded(next);
    if (next) onArrive(next.objectiveId);
  }

  useEffect(() => {
    if (incoming === undefined) return;
    void navigate({
      to: ".",
      search: true,
      state: (prev) => ({ ...prev, divisionListAdded: undefined }),
      replace: true,
      resetScroll: false,
    });
  }, [incoming, navigate]);

  useEffect(() => {
    if (!added || shown.current === added) return;
    const row = rowOf(listRef.current, added);
    if (!row) return;
    shown.current = added;
    row.scrollIntoView({ block: "center" });
    row.querySelector<HTMLElement>("a[href]")?.focus({ preventScroll: true });
  });

  return added;
}
