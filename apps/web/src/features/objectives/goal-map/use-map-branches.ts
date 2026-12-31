import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import {
  branchesAbove,
  firstOpenBranches,
  type MapItem,
} from "@/features/objectives/goal-map/map-items";
import { rememberBranches, rememberedBranches } from "@/features/objectives/goal-map/map-memory";
import {
  branchesText,
  branchKeyOf,
  parseBranches,
  type GoalSearch,
} from "@/features/objectives/goals/goal-search";

export function useMapBranches(root: MapItem, place: string) {
  const { open } = useSearch({ strict: false }) as GoalSearch;
  const navigate = useNavigate();
  const [kept, setKept] = useState(() => rememberedBranches(place));
  const branches = parseBranches(open) ?? parseBranches(kept) ?? firstOpenBranches(root);
  const change = (next: ReadonlySet<string>) => {
    const text = branchesText(next);
    rememberBranches(place, text);
    setKept(text);
    void navigate({
      to: ".",
      search: ((prev: GoalSearch) => ({ ...prev, open: text })) as never,
      state: (prev) => prev,
      replace: true,
      resetScroll: false,
    });
  };
  return {
    isOpen: (id: string) => branches.has(branchKeyOf(id)),
    flip: (id: string) => {
      const next = new Set(branches);
      const key = branchKeyOf(id);
      if (!next.delete(key)) next.add(key);
      change(next);
    },
    openPathTo: (id: string) => {
      const closed = branchesAbove(root, id)
        .map(branchKeyOf)
        .filter((key) => !branches.has(key));
      if (closed.length > 0) change(new Set([...branches, ...closed]));
    },
  };
}
