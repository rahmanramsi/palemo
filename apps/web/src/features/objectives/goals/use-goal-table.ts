import { useLingui } from "@lingui/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import { setGoalFolds, useGoalFolds } from "@/features/objectives/goals/goal-folds";
import {
  goalSortText,
  nextGoalSort,
  parseGoalSort,
  type GoalGroup,
  type GoalSearch,
  type GoalSortKey,
} from "@/features/objectives/goals/goal-search";
import { useOpenedDivisions } from "@/features/objectives/goals/goal-tree-queries";
import {
  goalBranches,
  goalLines,
  goalNodes,
  goalPathTo,
  isFiltered,
  OPEN_ALL_KPIS_MAX,
  type GoalFilter,
  type GoalNode,
} from "@/features/objectives/goals/goal-tree";
import {
  goalFilterKeys,
  goalViewOf,
  rememberGoalView,
  type GoalView,
} from "@/features/objectives/goals/goal-view";

const foldOf = (year: number, key: string) => `${year}/${key}`;

export function useGoalView() {
  const search = useSearch({ strict: false }) as GoalSearch;
  const navigate = useNavigate();
  const view = goalViewOf(search);
  const text = JSON.stringify(view);
  const seen = useRef(text);
  useEffect(() => {
    const before = JSON.parse(seen.current) as GoalView;
    seen.current = text;
    rememberGoalView(before, JSON.parse(text) as GoalView);
  }, [text]);
  const update = (patch: GoalView) => {
    rememberGoalView(view, { ...view, ...patch });
    void navigate({
      to: ".",
      search: ((prev: GoalSearch) => ({ ...prev, ...patch })) as never,
      resetScroll: false,
    });
  };
  const filter: GoalFilter = {
    late: search.risk === "late",
    needsActual: search.needs_checkin === true,
    withoutPic: search.without_pic === true,
  };
  const sort = parseGoalSort(search.sort);
  const group: GoalGroup = search.group ?? "mission";
  return {
    filter,
    filterCount: goalFilterKeys.filter((key) => search[key]).length,
    sort,
    group,
    setFilter: (next: Partial<GoalFilter>) => {
      const wanted = { ...filter, ...next };
      update({
        risk: wanted.late ? "late" : undefined,
        needs_checkin: wanted.needsActual || undefined,
        without_pic: wanted.withoutPic || undefined,
      });
    },
    setGroup: (next: GoalGroup) => update({ group: next === "mission" ? undefined : next }),
    sortBy: (by: GoalSortKey) => {
      const next = nextGoalSort(sort, by);
      update({ sort: next ? goalSortText(next) : undefined });
    },
  };
}

type Revealed = { id: string } | null;

function useKeptRows(reveal: Revealed, filterText: string): ReadonlySet<string> {
  const [kept, setKept] = useState<{
    reveal: Revealed;
    filterText: string;
    ids: ReadonlySet<string>;
  }>({ reveal: null, filterText, ids: new Set() });
  if (kept.reveal === reveal && kept.filterText === filterText) return kept.ids;
  const ids = new Set(kept.filterText === filterText ? kept.ids : []);
  if (reveal && reveal !== kept.reveal) ids.add(reveal.id);
  setKept({ reveal, filterText, ids });
  return ids;
}

export function useGoalTable({
  divisions,
  wholeOrganization,
  year,
  reveal,
}: {
  divisions: readonly GoalTreeDivision[];
  wholeOrganization: boolean;
  year: number;
  reveal: Revealed;
}) {
  const { i18n } = useLingui();
  const view = useGoalView();
  const folds = useGoalFolds();
  const { filter, sort, group } = view;
  const filtered = isFiltered(filter);
  const keep = useKeptRows(reveal, JSON.stringify(filter));
  const compare = useMemo(
    () => new Intl.Collator(i18n.locale, { numeric: true, sensitivity: "base" }).compare,
    [i18n.locale],
  );
  const rowIds = new Set(
    wholeOrganization
      ? divisions
          .filter((division) => !division.loaded || division.truncated)
          .map((division) => division.id)
      : [],
  );
  const openedIds = [...rowIds].filter((id) => folds[foldOf(year, `division.${id}`)] === true);
  const opened = useOpenedDivisions(openedIds, year);
  const shown = divisions.map((division) => opened.get(division.id)?.division ?? division);
  const nodes = goalNodes(shown, {
    group,
    filter,
    keep,
    sort,
    compare,
    asRows: (division) => rowIds.has(division.id),
  });
  const kpiCount = shown.reduce(
    (sum, division) => sum + (rowIds.has(division.id) ? 0 : division.kpi_count),
    0,
  );
  const allOpen = filtered || kpiCount <= OPEN_ALL_KPIS_MAX;
  const slotOf = (node: GoalNode) =>
    foldOf(year, filtered && node.kind !== "division" ? `filtered/${node.key}` : node.key);
  const isOpen = (node: GoalNode) =>
    folds[slotOf(node)] ?? (node.kind !== "division" && (allOpen || node.kind === "mission"));
  const setOpen = (changed: readonly GoalNode[], open: boolean) =>
    setGoalFolds(Object.fromEntries(changed.map((node) => [slotOf(node), open])));
  const branches = goalBranches(nodes).filter((node) => node.kind !== "division");
  return {
    ...view,
    filtered,
    nodes,
    lines: goalLines(nodes, isOpen),
    opened,
    branches,
    everythingOpen: branches.length > 0 && branches.every(isOpen),
    setOpen,
    openPathTo: (id: string) => {
      const above = (goalPathTo(nodes, id) ?? []).filter((node) => !isOpen(node));
      if (above.length > 0) setOpen(above, true);
    },
    clearFilters: () => view.setFilter({ late: false, needsActual: false, withoutPic: false }),
  };
}

export type GoalTable = ReturnType<typeof useGoalTable>;
