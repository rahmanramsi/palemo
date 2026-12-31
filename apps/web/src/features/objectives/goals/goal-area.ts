import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef } from "react";

import { useActiveDivisionId, useSwitchActiveDivision } from "@/app/active-division";
import { useObjectiveAccess } from "@/features/objectives/access";
import { chooseGoalArea } from "@/features/objectives/goals/chosen-goal-area";
import { useDivisionLookup } from "@/shared/lookups/divisions";

type AreaSearch = Record<string, unknown> & { division?: string | undefined };

function useSwitchToRequested(requested: string | undefined) {
  const activeId = useActiveDivisionId();
  const { switchTo, isPending } = useSwitchActiveDivision();
  const navigate = useNavigate();
  const asked = useRef<string | undefined>(undefined);
  const settle = useEffectEvent((divisionId: string) => {
    if (divisionId !== activeId && asked.current !== divisionId) {
      asked.current = divisionId;
      switchTo(divisionId);
      return;
    }
    if (isPending) return;
    void navigate({
      to: ".",
      search: ((prev: AreaSearch) => ({ ...prev, division: undefined })) as never,
      state: true,
      replace: true,
      resetScroll: false,
    });
  });
  useEffect(() => {
    if (requested) settle(requested);
    else asked.current = undefined;
  }, [requested, activeId, isPending]);
}

const areaBoundParams = [
  "show",
  "open",
  "kpi",
  "checkin",
  "period",
  "edit",
  "people",
  "editMission",
] as const;

function useDropItemsOfOtherArea(divisionId: string | null, requested: string | undefined) {
  const navigate = useNavigate();
  const shownFor = useRef(divisionId);
  const drop = useEffectEvent(() => {
    void navigate({
      to: ".",
      search: ((prev: AreaSearch) => {
        const next = { ...prev };
        for (const key of areaBoundParams) next[key] = undefined;
        return next;
      }) as never,
      replace: true,
      resetScroll: false,
    });
  });
  useEffect(() => {
    const before = shownFor.current;
    shownFor.current = divisionId;
    if (requested || before === null || divisionId === null) return;
    if (before !== divisionId) drop();
  }, [divisionId, requested]);
}

export type GoalArea = {
  divisionId: string | null;
  seesAll: boolean;
  wholeOrganization: boolean;
  pending: boolean;
};

export function useGoalArea({ wholeOrganization }: { wholeOrganization: boolean }): GoalArea {
  const { division: requested } = useSearch({ strict: false }) as AreaSearch;
  const own = useObjectiveAccess().ownDivisionIds;
  const seesAll = own === null;
  const mayOpen = own === null || !requested || own.includes(requested);
  const activeId = useActiveDivisionId();
  const needsFirst = seesAll && !wholeOrganization && !requested && !activeId;
  const lookup = useDivisionLookup({ enabled: needsFirst });

  useSwitchToRequested(seesAll || !mayOpen ? undefined : requested);
  useEffect(() => {
    if (seesAll && (requested || wholeOrganization)) chooseGoalArea(requested ?? null);
  }, [seesAll, wholeOrganization, requested]);

  const fallback = wholeOrganization && seesAll ? null : activeId;
  const first = needsFirst ? (lookup.data?.options[0]?.id ?? null) : null;
  const divisionId = requested ?? fallback ?? first;
  useDropItemsOfOtherArea(divisionId, requested);
  return { divisionId, seesAll, wholeOrganization, pending: needsFirst && lookup.isPending };
}
