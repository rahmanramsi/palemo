import type { GoalLayout, GoalLayoutNode, Viewport } from "@/features/objectives/goal-map/layout";

export const goalMapMotionMs = 200;

export type GoalCard = {
  node: GoalLayoutNode;
  y: number;
  opacity: number;
  leaving: boolean;
};

type Pose = Pick<GoalCard, "y" | "opacity">;

export type GoalMotion = {
  from: ReadonlyMap<string, Pose>;
  leaving: readonly { card: GoalCard; toY: number }[];
};

function nearestAncestor<T>(
  node: GoalLayoutNode,
  nodes: ReadonlyMap<string, GoalLayoutNode>,
  find: (id: string) => T | undefined,
): T | undefined {
  let parentId = node.parentId;
  while (parentId !== null) {
    const found = find(parentId);
    if (found !== undefined) return found;
    parentId = nodes.get(parentId)?.parentId ?? null;
  }
  return undefined;
}

export function startGoalMotion(shown: readonly GoalCard[], layout: GoalLayout): GoalMotion {
  const shownCards = new Map(shown.map((card) => [card.node.id, card]));
  const shownNodes = new Map(shown.map((card) => [card.node.id, card.node]));
  const nextNodes = new Map(layout.nodes.map((node) => [node.id, node]));

  const from = new Map<string, Pose>();
  for (const node of layout.nodes) {
    const card = shownCards.get(node.id);
    const origin = nearestAncestor(node, nextNodes, (id) => shownCards.get(id));
    from.set(
      node.id,
      card ? { y: card.y, opacity: card.opacity } : { y: origin?.y ?? node.y, opacity: 0 },
    );
  }

  const leaving = shown
    .filter((card) => !nextNodes.has(card.node.id))
    .map((card) => {
      const target = nearestAncestor(card.node, shownNodes, (id) => nextNodes.get(id));
      return { card: { ...card, leaving: true }, toY: target?.y ?? card.y };
    });

  return { from, leaving };
}

const mix = (from: number, to: number, progress: number) => from + (to - from) * progress;

export function goalCardsAt(layout: GoalLayout, motion: GoalMotion, progress: number): GoalCard[] {
  if (progress >= 1) return settledGoalCards(layout);
  return [
    ...motion.leaving.map(({ card, toY }) => ({
      ...card,
      y: mix(card.y, toY, progress),
      opacity: mix(card.opacity, 0, progress),
    })),
    ...layout.nodes.map((node) => {
      const pose = motion.from.get(node.id) ?? { y: node.y, opacity: 1 };
      return {
        node,
        y: mix(pose.y, node.y, progress),
        opacity: mix(pose.opacity, 1, progress),
        leaving: false,
      };
    }),
  ];
}

export function settledGoalCards(layout: GoalLayout): GoalCard[] {
  return layout.nodes.map((node) => ({ node, y: node.y, opacity: 1, leaving: false }));
}

export function isGoalMotionStill(layout: GoalLayout, motion: GoalMotion): boolean {
  return (
    motion.leaving.length === 0 &&
    layout.nodes.every((node) => {
      const pose = motion.from.get(node.id);
      return pose?.y === node.y && pose.opacity === 1;
    })
  );
}

export function viewportAt(from: Viewport, to: Viewport, progress: number): Viewport {
  return {
    x: mix(from.x, to.x, progress),
    y: mix(from.y, to.y, progress),
    zoom: to.zoom,
  };
}

const easeOutControlPoints = { x1: 0.23, y1: 1, x2: 0.32, y2: 1 };

function bezierCoordinate(first: number, second: number, t: number): number {
  const rest = 1 - t;
  return 3 * rest * rest * t * first + 3 * rest * t * t * second + t * t * t;
}

export function easeOut(elapsed: number): number {
  if (elapsed <= 0) return 0;
  if (elapsed >= 1) return 1;
  const { x1, y1, x2, y2 } = easeOutControlPoints;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 20; step++) {
    const middle = (low + high) / 2;
    if (bezierCoordinate(x1, x2, middle) < elapsed) low = middle;
    else high = middle;
  }
  return bezierCoordinate(y1, y2, (low + high) / 2);
}
