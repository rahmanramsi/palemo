import type { ListProjectsParams } from "@/api/generated/model/listProjectsParams";

export const PROJECT_PANEL_LIMIT = 50;
export const PROJECT_ORDER_MAX = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function orderOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id): id is string => typeof id === "string" && UUID.test(id));
  return [...new Set(ids.map((id) => id.toLowerCase()))].slice(0, PROJECT_ORDER_MAX);
}

export function parseProjectOrder(raw: string | null): readonly string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) ? orderOf(value["order"]) : [];
  } catch {
    return [];
  }
}

export function serializeProjectOrder(order: readonly string[]): string {
  return JSON.stringify({ order: orderOf(order) });
}

export function projectPanelParams(divisionId: string): ListProjectsParams {
  return {
    division_id: divisionId,
    fields: "compact",
    status: ["active"],
    sort: "name",
    limit: PROJECT_PANEL_LIMIT,
  };
}

export function progressOf(project: { tasks_done: number; tasks_total: number }): number {
  return project.tasks_total > 0 ? (project.tasks_done / project.tasks_total) * 100 : 0;
}

export function orderedProjects<T extends { id: string }>(
  projectsByName: readonly T[],
  order: readonly string[],
): T[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const rankOf = (project: T) => rank.get(project.id.toLowerCase()) ?? order.length;
  return [...projectsByName].sort((a, b) => rankOf(a) - rankOf(b));
}

export function moveProject(
  visible: readonly string[],
  stored: readonly string[],
  movedId: string,
  targetIndex: number,
): string[] {
  const without = visible.filter((id) => id !== movedId);
  const index = Math.max(0, Math.min(targetIndex, without.length));
  const next = [...without.slice(0, index), movedId, ...without.slice(index)].map((id) =>
    id.toLowerCase(),
  );
  const kept = stored.filter((id) => !next.includes(id));
  return [...next, ...kept].slice(0, PROJECT_ORDER_MAX);
}

export function withOpenProject<T extends { id: string }>(
  projects: readonly T[],
  open: T | null | undefined,
): T[] {
  if (!open || projects.some((project) => project.id === open.id)) return [...projects];
  return [...projects, open];
}

export function openProjectIdOf(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)(?:\/edit)?\/?$/.exec(pathname);
  const id = match?.[1];
  return id && UUID.test(id) ? id.toLowerCase() : null;
}
