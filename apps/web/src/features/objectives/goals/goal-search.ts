import { originSearchParam } from "@/app/navigation-origin";
import { goalStackParam } from "@/features/objectives/goals/goal-ref";
import {
  isoDate,
  optionalBoolean,
  optionalEnum,
  uuid,
  yearParam,
  type SearchField,
} from "@/shared/lib/search";

export const goalSortKeys = ["name", "achievement", "weight", "division"] as const;
export type GoalSortKey = (typeof goalSortKeys)[number];
export type GoalSort = { by: GoalSortKey; descending: boolean };

const textFirst = new Set<GoalSortKey>(["name", "division"]);

export function parseGoalSort(value: unknown): GoalSort | null {
  if (typeof value !== "string") return null;
  const by = goalSortKeys.find((key) => key === value.replace(/^-/, ""));
  return by ? { by, descending: value.startsWith("-") } : null;
}

export const goalSortText = ({ by, descending }: GoalSort) => `${descending ? "-" : ""}${by}`;

export function nextGoalSort(sort: GoalSort | null, by: GoalSortKey): GoalSort | null {
  const firstDescending = !textFirst.has(by);
  if (sort?.by !== by) return { by, descending: firstDescending };
  return sort.descending === firstDescending ? { by, descending: !firstDescending } : null;
}

const goalSortParam: SearchField<string | undefined, string | undefined> = {
  parse: (value) => {
    const sort = parseGoalSort(value);
    return sort ? goalSortText(sort) : undefined;
  },
};

const NO_BRANCH = "none";
const BRANCH_SEPARATOR = "_";
const BRANCHES_MAX = 150;
const BRANCH_KEY = /^[0-9a-f]{12}$/i;

export const branchKeyOf = (id: string) => id.slice(-12);

export function parseBranches(value: unknown): ReadonlySet<string> | null {
  if (typeof value !== "string" || value === "") return null;
  if (value === NO_BRANCH) return new Set();
  const keys = value.split(BRANCH_SEPARATOR).filter((key) => BRANCH_KEY.test(key));
  return keys.length > 0 ? new Set(keys.slice(-BRANCHES_MAX)) : null;
}

export function branchesText(branches: ReadonlySet<string>): string {
  return branches.size > 0 ? [...branches].slice(-BRANCHES_MAX).join(BRANCH_SEPARATOR) : NO_BRANCH;
}

const branchesParam: SearchField<string | undefined, string | undefined> = {
  parse: (value) => {
    const branches = parseBranches(value);
    return branches ? branchesText(branches) : undefined;
  },
};

export const goalGroups = ["mission", "pic", "kpi"] as const;
export type GoalGroup = (typeof goalGroups)[number];

const sharedParams = {
  division: uuid,
  year: yearParam,
  show: goalStackParam,
  kpi: uuid,
  checkin: optionalEnum(["new", "edit"]),
  period: isoDate,
  new: optionalEnum(["objective"]),
  edit: uuid,
  people: uuid,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  activity: optionalEnum(["open"]),
  from: originSearchParam,
};

export const goalTableParams = {
  ...sharedParams,
  group: optionalEnum(["pic", "kpi"]),
  sort: goalSortParam,
  risk: optionalEnum(["late"]),
  needs_checkin: optionalBoolean,
  without_pic: optionalBoolean,
};

export const goalMapParams = { ...sharedParams, open: branchesParam };

type SearchRecord = Record<string, unknown>;

export type GoalSearch = {
  division?: string | undefined;
  year?: number | undefined;
  show?: string | undefined;
  open?: string | undefined;
  group?: "pic" | "kpi" | undefined;
  sort?: string | undefined;
  risk?: "late" | undefined;
  needs_checkin?: boolean | undefined;
  without_pic?: boolean | undefined;
};

export function withoutMissionParam(search: SearchRecord): SearchRecord | null {
  if (!("mission" in search)) return null;
  const { mission, ...rest } = search;
  const shown = goalStackParam.parse(`mission.${String(mission)}`);
  return shown && rest["show"] === undefined ? { ...rest, show: shown } : rest;
}
