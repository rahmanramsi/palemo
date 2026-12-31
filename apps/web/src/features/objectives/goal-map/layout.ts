export type MapNode = { id: string; children: readonly MapNode[] };
export type MapSpot = { id: string; x: number; y: number; parent: string | null; level: number };
export type CardSize = { width: number; height: number; gap: number; far: number; drop: number };
export type MapPlan = { spots: ReadonlyMap<string, MapSpot>; width: number; height: number };
export type MapView = { x: number; y: number; zoom: number };
export type Box = { width: number; height: number };

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 1.5;
export const EDGE = 24;
const READABLE_ZOOM = 0.7;
const KEPT_IN_VIEW = 80;
const PILL_ROOM = 12;

type Shape = {
  left: number[];
  right: number[];
  place: (x: number, level: number, parent: string | null) => void;
};

export function planGoalMap(
  root: MapNode,
  isOpen: (id: string) => boolean,
  size: CardSize,
): MapPlan {
  const spots = new Map<string, MapSpot>();
  const half = size.width / 2;
  const spotAt = (id: string, x: number, level: number, parent: string | null) =>
    spots.set(id, { id, x, y: level * (size.height + size.drop), parent, level });

  const shapeOf = (node: MapNode): Shape => {
    const [first, ...rest] = isOpen(node.id) ? node.children.map(shapeOf) : [];
    if (!first)
      return {
        left: [-half],
        right: [half],
        place: (x, level, parent) => void spotAt(node.id, x, level, parent),
      };
    const placed = [{ shape: first, at: 0 }];
    const left = [...first.left];
    const right = [...first.right];
    for (const shape of rest) {
      const at = Math.max(
        ...shape.left.slice(0, right.length).map((edge, depth) => {
          const space = depth === 0 ? size.gap : size.far;
          return (right[depth] ?? 0) - edge + space;
        }),
      );
      placed.push({ shape, at });
      shape.left.forEach((edge, depth) => {
        if (depth >= left.length) left[depth] = edge + at;
      });
      shape.right.forEach((edge, depth) => {
        right[depth] = edge + at;
      });
    }
    const middle = (placed.at(-1)?.at ?? 0) / 2;
    return {
      left: [-half, ...left.map((edge) => edge - middle)],
      right: [half, ...right.map((edge) => edge - middle)],
      place: (x, level, parent) => {
        spotAt(node.id, x, level, parent);
        for (const child of placed) child.shape.place(x + child.at - middle, level + 1, node.id);
      },
    };
  };

  const whole = shapeOf(root);
  const low = Math.min(...whole.left);
  whole.place(-low, 0, null);
  const depth = whole.left.length - 1;
  return {
    spots,
    width: Math.max(...whole.right) - low,
    height: depth * (size.height + size.drop) + size.height,
  };
}

export function linePath(from: MapSpot, to: MapSpot, size: CardSize): string {
  const top = from.y + size.height;
  const middle = (top + to.y) / 2;
  return `M${from.x} ${top}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
}

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export function keptInView(view: MapView, plan: MapPlan, box: Box): MapView {
  const x = Math.min(
    box.width - KEPT_IN_VIEW,
    Math.max(KEPT_IN_VIEW - plan.width * view.zoom, view.x),
  );
  const y = Math.min(
    box.height - KEPT_IN_VIEW,
    Math.max(KEPT_IN_VIEW - plan.height * view.zoom, view.y),
  );
  return { x, y, zoom: view.zoom };
}

const wholeZoom = (plan: MapPlan, box: Box) =>
  Math.min((box.width - EDGE * 2) / plan.width, (box.height - EDGE * 2 - PILL_ROOM) / plan.height);

export function coversCard(
  plan: MapPlan,
  view: MapView,
  box: Box,
  size: CardSize,
  corner: Box,
): boolean {
  if (corner.width === 0) return false;
  const left = box.width - corner.width;
  const top = box.height - corner.height;
  return [...plan.spots.values()].some((spot) => {
    const start = (spot.x - size.width / 2) * view.zoom + view.x;
    const end = start + size.width * view.zoom;
    const upper = spot.y * view.zoom + view.y;
    const lower = upper + (size.height + PILL_ROOM) * view.zoom;
    return start < box.width && end > left && upper < box.height && lower > top;
  });
}

export function startView(
  plan: MapPlan,
  box: Box,
  rootId: string,
  size: CardSize,
  corner: Box,
): MapView {
  const at = (zoom: number): MapView => ({
    zoom,
    x: box.width / 2 - (plan.spots.get(rootId)?.x ?? 0) * zoom,
    y: EDGE,
  });
  const whole = wholeZoom(plan, box);
  const view = at(whole >= READABLE_ZOOM ? Math.min(1, whole) : 1);
  if (!coversCard(plan, view, box, size, corner)) return view;
  const above = (box.height - corner.height - EDGE) / (plan.height + PILL_ROOM);
  return above >= READABLE_ZOOM ? at(Math.min(view.zoom, above)) : view;
}

export function fittedView(plan: MapPlan, box: Box): MapView {
  const zoom = clampZoom(Math.min(1, wholeZoom(plan, box)));
  return {
    zoom,
    x: (box.width - plan.width * zoom) / 2,
    y: Math.max(EDGE, (box.height - plan.height * zoom) / 2),
  };
}

export function zoomedAt(view: MapView, wanted: number, x: number, y: number): MapView {
  const zoom = clampZoom(wanted);
  return {
    zoom,
    x: x - ((x - view.x) * zoom) / view.zoom,
    y: y - ((y - view.y) * zoom) / view.zoom,
  };
}

export function zoomStep(zoom: number, sign: 1 | -1): number {
  const next = sign > 0 ? Math.floor(zoom * 4 + 1.001) / 4 : Math.ceil(zoom * 4 - 1.001) / 4;
  return clampZoom(next);
}

export function viewShowing(
  view: MapView,
  spots: readonly MapSpot[],
  size: CardSize,
  box: Box,
  corner: Box,
): MapView {
  const [main] = spots;
  if (!main) return view;
  const left = (main.x - size.width / 2) * view.zoom + view.x;
  const right = left + size.width * view.zoom;
  const top = main.y * view.zoom + view.y;
  const bottom = top + size.height * view.zoom;
  let dx = 0;
  let dy = 0;
  if (left < EDGE) dx = EDGE - left;
  else if (right > box.width - EDGE) dx = Math.max(box.width - EDGE - right, EDGE - left);
  if (top < EDGE) dy = EDGE - top;
  else if (bottom > box.height - EDGE) dy = Math.max(box.height - EDGE - bottom, EDGE - top);
  if (spots.length > 1) {
    const lowest = Math.max(...spots.map((spot) => (spot.y + size.height) * view.zoom + view.y));
    const over = lowest + 16 + dy - (box.height - EDGE);
    if (over > 0) dy -= Math.min(over, top + dy - EDGE);
  }
  if (corner.width > 0) {
    const overX = right + dx - (box.width - corner.width);
    const overY = bottom + PILL_ROOM * view.zoom + dy - (box.height - corner.height);
    if (overX > 0 && overY > 0) {
      const fitsAbove = top + dy - overY >= EDGE;
      const fitsBeside = left + dx - overX >= EDGE;
      if (fitsAbove && (overY <= overX || !fitsBeside)) dy -= overY;
      else if (fitsBeside) dx -= overX;
    }
  }
  return dx === 0 && dy === 0 ? view : { ...view, x: view.x + dx, y: view.y + dy };
}

export function spotsInView(plan: MapPlan, view: MapView, box: Box, size: CardSize): MapSpot[] {
  const margin = size.width;
  const left = -view.x / view.zoom - margin;
  const right = (box.width - view.x) / view.zoom + margin;
  const top = -view.y / view.zoom - margin;
  const bottom = (box.height - view.y) / view.zoom + margin;
  return [...plan.spots.values()].filter(
    (spot) =>
      spot.x + size.width / 2 >= left &&
      spot.x - size.width / 2 <= right &&
      spot.y + size.height >= top &&
      spot.y <= bottom,
  );
}
