import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Mission } from "@/api/generated/model/mission";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";

export type GoalNodeKind = "vision" | "mission" | "objective" | "kpi";

type TreeBase<K extends GoalNodeKind> = { kind: K; id: string; children: GoalTreeNode[] };

export type VisionTreeNode = TreeBase<"vision"> & { divisionId: string; text: string | null };
export type MissionTreeNode = TreeBase<"mission"> & {
  mission: Mission;
  summary: MissionSummaryItem | null;
};
export type ObjectiveTreeNode = TreeBase<"objective"> & { objective: Objective };
export type KpiTreeNode = TreeBase<"kpi"> & { kpi: KpiSummary; objectiveId: string };

export type GoalTreeNode = VisionTreeNode | MissionTreeNode | ObjectiveTreeNode | KpiTreeNode;

export type GoalTreeInput = {
  divisionId: string;
  vision: string | null;
  missions: readonly Mission[];
  missionSummary?: readonly MissionSummaryItem[] | undefined;
  objectives: readonly Objective[];
};

export const goalNodeId = {
  vision: (divisionId: string) => `vision:${divisionId}`,
  mission: (missionId: string) => `mission:${missionId}`,
  objective: (objectiveId: string) => `objective:${objectiveId}`,
  kpi: (kpiId: string) => `kpi:${kpiId}`,
};

export function buildGoalTree(input: GoalTreeInput): VisionTreeNode {
  const objectivesByMission = new Map<string, Objective[]>();
  for (const objective of input.objectives) {
    const list = objectivesByMission.get(objective.mission.id);
    if (list) list.push(objective);
    else objectivesByMission.set(objective.mission.id, [objective]);
  }
  const summaryByMission = new Map<string, MissionSummaryItem>();
  for (const item of input.missionSummary ?? []) summaryByMission.set(item.mission.id, item);

  const orderedMissions: Mission[] = [];
  const seen = new Set<string>();
  const add = (mission: Mission) => {
    if (seen.has(mission.id)) return;
    seen.add(mission.id);
    orderedMissions.push(mission);
  };
  for (const item of input.missionSummary ?? []) add(item.mission);
  for (const mission of input.missions) add(mission);
  for (const objective of input.objectives) add(objective.mission);

  const missionNodes: MissionTreeNode[] = orderedMissions.map((mission) => ({
    kind: "mission",
    id: goalNodeId.mission(mission.id),
    mission,
    summary: summaryByMission.get(mission.id) ?? null,
    children: (objectivesByMission.get(mission.id) ?? []).map((objective): ObjectiveTreeNode => ({
      kind: "objective",
      id: goalNodeId.objective(objective.id),
      objective,
      children: objective.kpis.map((kpi): KpiTreeNode => ({
        kind: "kpi",
        id: goalNodeId.kpi(kpi.id),
        kpi,
        objectiveId: objective.id,
        children: [],
      })),
    })),
  }));

  return {
    kind: "vision",
    id: goalNodeId.vision(input.divisionId),
    divisionId: input.divisionId,
    text: input.vision,
    children: missionNodes,
  };
}

export type GoalLayoutMetrics = {
  nodeWidth: number;
  unmeasuredHeight: number;
  columnGap: number;
  rowGap: number;
};

export const defaultGoalLayoutMetrics: GoalLayoutMetrics = {
  nodeWidth: 256,
  unmeasuredHeight: 112,
  columnGap: 56,
  rowGap: 16,
};

export type GoalLayoutNode = {
  id: string;
  parentId: string | null;
  kind: GoalNodeKind;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  measured: boolean;
  childCount: number;
  collapsed: boolean;
  item: GoalTreeNode;
};

export type GoalLayout = {
  nodes: GoalLayoutNode[];
  width: number;
  height: number;
  measured: boolean;
};

export type GoalNodeHeights = ReadonlyMap<string, number>;

export function layoutGoalMap(
  root: GoalTreeNode,
  collapsed: ReadonlySet<string>,
  heights: GoalNodeHeights,
  metrics: GoalLayoutMetrics = defaultGoalLayoutMetrics,
): GoalLayout {
  const nodes: GoalLayoutNode[] = [];
  let maxDepth = 0;

  const placeSubtree = (
    node: GoalTreeNode,
    parentId: string | null,
    depth: number,
    top: number,
  ): number => {
    const measuredHeight = heights.get(node.id);
    const height = measuredHeight ?? metrics.unmeasuredHeight;
    const folded = node.children.length > 0 && collapsed.has(node.id);
    maxDepth = Math.max(maxDepth, depth);
    nodes.push({
      id: node.id,
      parentId,
      kind: node.kind,
      depth,
      x: depth * (metrics.nodeWidth + metrics.columnGap),
      y: top,
      width: metrics.nodeWidth,
      height,
      measured: measuredHeight !== undefined,
      childCount: node.children.length,
      collapsed: folded,
      item: node,
    });
    let bottom = top + height;
    let childTop = top;
    for (const child of folded ? [] : node.children) {
      const childBottom = placeSubtree(child, node.id, depth + 1, childTop);
      bottom = Math.max(bottom, childBottom);
      childTop = childBottom + metrics.rowGap;
    }
    return bottom;
  };

  const height = placeSubtree(root, null, 0, 0);
  return {
    nodes,
    width: maxDepth * (metrics.nodeWidth + metrics.columnGap) + metrics.nodeWidth,
    height,
    measured: nodes.every((n) => n.measured),
  };
}

export function withMeasuredHeights(
  heights: GoalNodeHeights,
  measured: readonly { id: string; height: number }[],
): GoalNodeHeights {
  const changed = measured.filter((m) => heights.get(m.id) !== m.height);
  if (changed.length === 0) return heights;
  const next = new Map(heights);
  for (const m of changed) next.set(m.id, m.height);
  return next;
}

const foldedOnOpen: Record<GoalNodeKind, boolean> = {
  vision: false,
  mission: false,
  objective: true,
  kpi: false,
};

export function collapsedGoalNodes(root: GoalTreeNode, toggled: ReadonlySet<string>): Set<string> {
  const collapsed = new Set<string>();
  const visit = (node: GoalTreeNode) => {
    if (foldedOnOpen[node.kind] !== toggled.has(node.id)) collapsed.add(node.id);
    node.children.forEach(visit);
  };
  visit(root);
  return collapsed;
}

export function ancestorIdsOf(root: GoalTreeNode, id: string): string[] {
  for (const child of root.children) {
    if (child.id === id) return [root.id];
    const below = ancestorIdsOf(child, id);
    if (below.length > 0) return [root.id, ...below];
  }
  return [];
}

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };
export type Viewport = { x: number; y: number; zoom: number };

export const readableZoom = 0.85;

export function initialGoalViewport({
  content,
  container,
  focus,
  padding = 16,
  minReadableZoom = readableZoom,
  maxZoom = 1,
}: {
  content: Size;
  container: Size;
  focus: Rect;
  padding?: number;
  minReadableZoom?: number;
  maxZoom?: number;
}): Viewport {
  const fit = Math.min(
    (container.width - 2 * padding) / content.width,
    (container.height - 2 * padding) / content.height,
    maxZoom,
  );
  if (fit >= minReadableZoom) {
    return {
      x: (container.width - content.width * fit) / 2,
      y: (container.height - content.height * fit) / 2,
      zoom: fit,
    };
  }
  const zoom = minReadableZoom;
  return {
    x: padding - focus.x * zoom,
    y: padding - focus.y * zoom,
    zoom,
  };
}

export function isRectInView(rect: Rect, viewport: Viewport, container: Size): boolean {
  const left = rect.x * viewport.zoom + viewport.x;
  const top = rect.y * viewport.zoom + viewport.y;
  const right = left + rect.width * viewport.zoom;
  const bottom = top + rect.height * viewport.zoom;
  return left >= 0 && top >= 0 && right <= container.width && bottom <= container.height;
}

const firstChildrenRevealed = 3;
const revealMargin = 16;
const foldControlReach = 32;

type Span = { start: number; end: number };

function shiftIntoView(span: Span, size: number): number {
  const overflow = Math.max(0, span.end - (size - revealMargin));
  const shifted = span.start - overflow;
  return shifted < revealMargin ? revealMargin - span.start : -overflow;
}

export function revealChildrenViewport({
  viewport,
  container,
  parent,
  children,
}: {
  viewport: Viewport;
  container: Size;
  parent: Rect;
  children: readonly Rect[];
}): Viewport {
  const [first] = children;
  if (!first) return viewport;
  const toScreenX = (x: number) => x * viewport.zoom + viewport.x;
  const toScreenY = (y: number) => y * viewport.zoom + viewport.y;
  const fits = (child: Rect) =>
    (child.y + child.height - first.y) * viewport.zoom <= container.height - 2 * revealMargin;
  const last = children.slice(0, firstChildrenRevealed).findLast(fits) ?? first;

  const shiftX = shiftIntoView(
    { start: toScreenX(first.x), end: toScreenX(first.x + first.width) },
    container.width,
  );
  const shiftY = shiftIntoView(
    { start: toScreenY(first.y), end: toScreenY(last.y + last.height) },
    container.height,
  );
  const foldControlStart = toScreenX(parent.x + parent.width - foldControlReach);
  const furthestLeftShift = Math.min(0, -foldControlStart);
  return {
    x: viewport.x + Math.max(shiftX, furthestLeftShift),
    y: viewport.y + shiftY,
    zoom: viewport.zoom,
  };
}

export function toggleCollapsed(collapsed: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(collapsed);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export const goalMapAttributionStrip = 24;

export function goalMapNodeArea(container: Size): Size {
  return {
    width: container.width,
    height: Math.max(0, container.height - goalMapAttributionStrip),
  };
}
