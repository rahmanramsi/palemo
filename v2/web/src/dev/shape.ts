import {
  ACHIEVEMENT_ROTATION,
  COUNT_ROTATION,
  DATE_ROTATION,
  DIVISION_NAMES,
  EMAILS,
  ENTITY_NAMES,
  LONG_TEXT,
  PERSON_NAMES,
  PROJECT_TYPES,
  TITLES,
  UNITS,
} from "@/dev/fixtures";
import type { DataMode } from "@/dev/mode";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const UNTOUCHED_PATHS = [
  /^\/api\/v1\/me$/,
  /^\/api\/v1\/tenant$/,
  /^\/api\/v1\/auth\//,
  /^\/api\/v1\/me\/workspace-tabs$/,
  /^\/api\/v1\/me\/time-entries\/active$/,
  /^\/api\/v1\/platform\//,
  /\/document\/versions\//,
];
const NAME_ONLY_PATHS = [/^\/api\/v1\/me$/];

const PERSON_KEYS = new Set([
  "assignee",
  "assignees",
  "pics",
  "reviewers",
  "author",
  "user",
  "created_by_user",
  "status_changed_by",
  "submitted_by",
  "decided_by",
  "supervisors",
  "members",
  "actor",
  "before_people",
  "after_people",
]);
const PERSON_LIST_PATHS = [/\/users$/, /\/people$/, /\/share-targets$/];

const COUNT_KEYS: Record<string, number> = {
  member_count: 2147483647,
  overdue_task_count: 2147483647,
  pending_reviews_count: 100,
  open_comment_count: 500,
  shares_count: 50,
  kpis_needing_checkin: 2147483647,
  kpis_checkin_overdue: 2147483647,
  missing_checkin_count: 12,
};
const TOTAL_PAIRS: [string, string, number][] = [
  ["tasks_total", "tasks_done", 100000],
  ["checklist_total", "checklist_done", 200],
  ["task_count", "done_count", 2147483647],
];
const ACHIEVEMENT_KEYS = new Set(["achievement"]);
const DATE_KEYS = new Set(["due_date"]);

const GROW_LIMITS: Record<string, { worst: number; huge: number }> = {
  assignees: { worst: 10, huge: 10 },
  pics: { worst: 12, huge: 50 },
  reviewers: { worst: 5, huge: 50 },
  people: { worst: 14, huge: 200 },
  supervisors: { worst: 6, huge: 50 },
  members: { worst: 40, huge: 500 },
  checklist: { worst: 24, huge: 200 },
  related_knowledge: { worst: 10, huge: 10 },
  knowledge_links: { worst: 10, huge: 10 },
};

function isObject(value: Json): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick<T>(list: readonly T[], index: number): T {
  return list[((index % list.length) + list.length) % list.length] as T;
}

function hashCode(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function derivedId(id: string, copy: number): string {
  const tail = (hashCode(`${id}:${copy}`).toString(16) + copy.toString(16).padStart(4, "0"))
    .padStart(12, "0")
    .slice(-12);
  return `${id.slice(0, 24)}${tail}`;
}

function withNewIds(value: Json, copy: number): Json {
  if (Array.isArray(value)) return value.map((item) => withNewIds(item, copy));
  if (!isObject(value)) return value;
  const out: JsonObject = {};
  for (const [key, child] of Object.entries(value)) {
    out[key] = key === "id" && typeof child === "string" ? derivedId(child, copy) : child;
  }
  return out;
}

function synthesizePerson(key: string, seed: number): JsonObject {
  const id = derivedId("01900000-0000-7000-8000-000000000000", seed + 1);
  const name = pick(PERSON_NAMES, seed);
  if (key === "people")
    return { user: { id, name, role: "member" }, role: "member", is_pic: seed % 3 === 0 };
  if (key === "assignees") return { id, name, role: "member", is_primary: seed === 0 };
  return { id, name, role: "member" };
}

function grow(key: string, list: Json[], target: number, seed: number): Json[] {
  if (list.length >= target) return list.slice(0, target);
  const out = [...list];
  for (let i = list.length; i < target; i++) {
    const template = list.length > 0 ? list[i % list.length] : undefined;
    if (
      template !== undefined &&
      key !== "assignees" &&
      key !== "pics" &&
      key !== "reviewers" &&
      key !== "people" &&
      key !== "supervisors" &&
      key !== "members"
    ) {
      out.push(withNewIds(template, i));
    } else if (PERSON_KEYS.has(key) || key === "people") {
      out.push(synthesizePerson(key, seed + i));
    } else {
      break;
    }
  }
  return out;
}

interface Ctx {
  mode: DataMode;
  person: boolean;
  index: number;
}

function shapeArray(key: string, list: Json[], ctx: Ctx, path: string, depth: number): Json[] {
  const childPerson =
    PERSON_KEYS.has(key) ||
    (key === "items" &&
      depth === 0 &&
      PERSON_LIST_PATHS.some((re) => re.test(path.split("?")[0] ?? path)));
  let next = list;
  const isTopList = key === "items" || key.startsWith("top_");
  if (ctx.mode === "empty") next = [];
  else if (ctx.mode === "one") next = list.slice(0, 1);
  else if (ctx.mode === "huge") {
    if (isTopList && list.length > 0) {
      const limit = Number(new URLSearchParams(path.split("?")[1] ?? "").get("limit")) || 100;
      next = [...list];
      for (let copy = 1; next.length < Math.min(limit, 100); copy++) {
        for (const item of list) {
          if (next.length >= Math.min(limit, 100)) break;
          next.push(withNewIds(item, copy));
        }
      }
    } else if (GROW_LIMITS[key]) next = grow(key, list, GROW_LIMITS[key].huge, ctx.index);
  } else if (ctx.mode === "worst" && GROW_LIMITS[key]) {
    const limits = GROW_LIMITS[key];
    const target = [limits.worst, 0, 1, 2][ctx.index % 4] ?? limits.worst;
    next =
      key === "assignees" || key === "people" || key === "pics"
        ? grow(key, list, Math.max(target, key === "pics" ? 1 : 0), ctx.index)
        : grow(key, list, target, ctx.index);
  }
  return next.map((item, index) =>
    walk(
      item,
      { ...ctx, person: childPerson, index: isTopList ? index : ctx.index * 7 + index },
      path,
      depth + 1,
    ),
  );
}

function shapeString(key: string, value: string, ctx: Ctx, object: JsonObject): Json {
  if (ctx.mode === "empty") {
    if (
      [
        "description",
        "status_reason",
        "project_type",
        "submit_notes",
        "decision_notes",
        "note",
      ].includes(key)
    )
      return null;
    return value;
  }
  if (ctx.mode !== "worst" && ctx.mode !== "huge") return value;
  const i = ctx.index;
  switch (key) {
    case "name":
      if (ctx.person || "email" in object || "is_primary" in object) return pick(PERSON_NAMES, i);
      return pick(ENTITY_NAMES, i);
    case "email":
      return pick(EMAILS, i);
    case "title":
    case "task_title":
      return pick(TITLES, i);
    case "division_name":
    case "file_division":
      return pick(DIVISION_NAMES, i);
    case "kpi_name":
    case "objective_name":
    case "project_name":
    case "entity_name":
      return pick(ENTITY_NAMES, i + 3);
    case "description":
    case "status_reason":
    case "submit_notes":
    case "decision_notes":
      return i % 3 === 2
        ? value
        : pick(LONG_TEXT, i).slice(0, key === "status_reason" ? 500 : 4000);
    case "project_type":
      return pick(PROJECT_TYPES, i).slice(0, 64);
    case "unit":
      return pick(UNITS, i).slice(0, 32);
    default:
      return value;
  }
}

function shapeNumber(key: string, value: number, ctx: Ctx): number {
  if (ctx.mode === "empty") return key in COUNT_KEYS ? 0 : value;
  if (ctx.mode === "one") return key in COUNT_KEYS ? 1 : value;
  if (ctx.mode !== "worst" && ctx.mode !== "huge") return value;
  const max = COUNT_KEYS[key];
  if (max !== undefined)
    return ctx.mode === "huge"
      ? Math.min(max, 1284)
      : Math.min(max, pick(COUNT_ROTATION, ctx.index));
  if (ACHIEVEMENT_KEYS.has(key)) return pick(ACHIEVEMENT_ROTATION, ctx.index);
  return key === "progress"
    ? pick([100, 0, 33.333333, 99.95], ctx.index)
    : pick(ACHIEVEMENT_ROTATION, ctx.index);
  return value;
}

function walk(value: Json, ctx: Ctx, path: string, depth: number): Json {
  if (Array.isArray(value)) return shapeArray("", value, ctx, path, depth);
  if (!isObject(value)) return value;
  const out: JsonObject = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "permissions" || key.endsWith("_id") || key.endsWith("_ids") || key === "id") {
      out[key] = child;
    } else if (Array.isArray(child)) {
      out[key] = shapeArray(key, child, ctx, path, depth);
    } else if (isObject(child)) {
      out[key] = walk(child, { ...ctx, person: PERSON_KEYS.has(key) }, path, depth + 1);
    } else if (typeof child === "string") {
      out[key] = shapeString(key, child, ctx, value);
    } else if (typeof child === "number") {
      out[key] = shapeNumber(key, child, ctx);
    } else if (child === null && ctx.mode === "worst" && DATE_KEYS.has(key)) {
      out[key] = pick(DATE_ROTATION, ctx.index);
    } else {
      out[key] = child;
    }
  }
  for (const [total, done, max] of TOTAL_PAIRS) {
    const t = out[total];
    const d = out[done];
    if (
      typeof t === "number" &&
      typeof d === "number" &&
      (ctx.mode === "worst" || ctx.mode === "huge")
    ) {
      const nextTotal = Math.min(max, pick(COUNT_ROTATION, ctx.index));
      out[total] = nextTotal;
      out[done] = Math.min(nextTotal, pick([nextTotal - 1, 1, 0, nextTotal, 3], ctx.index));
      if (typeof out.progress === "number") {
        const nextDone = out[done] as number;
        out.progress = nextTotal === 0 ? 0 : Math.round((nextDone / nextTotal) * 1000) / 10;
      }
    } else if (typeof t === "number" && typeof d === "number" && ctx.mode === "empty") {
      out[total] = 0;
      out[done] = 0;
    }
  }
  if (ctx.mode === "worst" && typeof out.due_date === "string" && ctx.index % 4 === 0) {
    out.due_date = "2024-01-31";
  }
  if (Array.isArray(out.assignees) && out.assignees.length === 0 && "assignee" in out) {
    out.assignee = null;
    if ("assignee_id" in out) out.assignee_id = null;
  }
  return out;
}

export function shapeResponse(mode: DataMode, method: string, url: string, body: unknown): unknown {
  if (mode === "demo" || method !== "GET") return body;
  const path = url.startsWith("http") ? new URL(url).pathname + new URL(url).search : url;
  const pathname = path.split("?")[0] ?? path;
  if (NAME_ONLY_PATHS.some((re) => re.test(pathname))) {
    if (mode !== "worst" && mode !== "huge") return body;
    const me = body as JsonObject;
    return {
      ...me,
      pending_reviews_count: 100,
      user: walk(me.user ?? null, { mode: "worst", person: true, index: 2 }, path, 1),
    };
  }
  if (UNTOUCHED_PATHS.some((re) => re.test(pathname))) return body;
  return walk(body as Json, { mode, person: false, index: 0 }, path, 0);
}
