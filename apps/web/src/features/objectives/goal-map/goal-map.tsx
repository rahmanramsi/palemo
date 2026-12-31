import { useLingui } from "@lingui/react/macro";
import { MapIcon, MaximizeIcon, MinusIcon, PlusIcon, type LucideIcon } from "lucide-react";
import {
  memo,
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import { Button } from "@/components/ui/button";
import { GoalMapCard } from "@/features/objectives/goal-map/goal-map-card";
import {
  coversCard,
  fittedView,
  keptInView,
  linePath,
  MAX_ZOOM,
  MIN_ZOOM,
  planGoalMap,
  spotsInView,
  startView,
  viewShowing,
  zoomedAt,
  zoomStep,
  type Box,
  type CardSize,
  type MapPlan,
  type MapView,
} from "@/features/objectives/goal-map/layout";
import { goalMapRoot, mapItemsById } from "@/features/objectives/goal-map/map-items";
import {
  miniMapChosen,
  miniMapShown,
  rememberedMapView,
  rememberMapView,
  rememberMiniMap,
  startWithoutMiniMap,
} from "@/features/objectives/goal-map/map-memory";
import { MINI_MAP_SIZE, MiniMap } from "@/features/objectives/goal-map/mini-map";
import { useMapBranches } from "@/features/objectives/goal-map/use-map-branches";
import { useMapGestures } from "@/features/objectives/goal-map/use-map-gestures";
import { useGoalPanel } from "@/features/objectives/goals/goal-panel-context";
import { parseGoalRef } from "@/features/objectives/goals/goal-ref";
import { useHrefTemplate } from "@/features/objectives/goals/use-href-template";
import { useFormat } from "@/shared/lib/format";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const MINI_MAP_MIN_WIDTH = 600;
const MINI_MAP_GAP = 8;
const CORNER_ROOM = 8;
const DRAW_ALL_MAX = 150;
const PAN_STEP = 80;

const arrowWays: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function cardSize(): CardSize {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  return { width: 240 * rem, height: 150 * rem, gap: 20 * rem, far: 36 * rem, drop: 60 * rem };
}

const Lines = memo(function Lines({ plan, size }: { plan: MapPlan; size: CardSize }) {
  const path = [...plan.spots.values()]
    .map((spot) => {
      const parent = spot.parent === null ? undefined : plan.spots.get(spot.parent);
      return parent ? linePath(parent, spot, size) : "";
    })
    .join("");
  return (
    <svg
      aria-hidden="true"
      width={plan.width}
      height={plan.height}
      className="pointer-events-none absolute top-0 left-0 overflow-visible text-input"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
});

function ToolButton({
  label,
  icon: Icon,
  pressed,
  ...props
}: {
  label: string;
  icon: LucideIcon;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
      focusableWhenDisabled
      className={cn(
        "text-muted-foreground pointer-coarse:size-11",
        pressed && "bg-muted text-foreground",
      )}
      {...props}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

const anchorOf = (stage: HTMLElement | null, id: string) =>
  stage?.querySelector<HTMLElement>(`[data-map-card="${CSS.escape(id)}"] [data-goal-title]`);

export function GoalMap({
  division,
  year,
  reveal,
  corner,
}: {
  division: GoalTreeDivision;
  year: number;
  reveal: { id: string } | null;
  corner?: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const phone = useIsMobile();
  const panel = useGoalPanel();
  const hrefTemplate = useHrefTemplate();
  const place = `${division.id}/${year}`;
  const [size] = useState(cardSize);
  const [mini, setMini] = useState(() => miniMapShown(place, !phone));
  const root = useMemo(() => goalMapRoot(division), [division]);
  const items = useMemo(() => mapItemsById(root), [root]);
  const { isOpen, flip, openPathTo } = useMapBranches(root, place);
  const openIds = [...items.keys()].filter(isOpen).join();
  const plan = useMemo(() => {
    const open = new Set(openIds.split(","));
    return planGoalMap(root, (id) => open.has(id), size);
  }, [root, openIds, size]);

  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [glides, setGlides] = useState(false);
  const [reached, setReached] = useState<string | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const live = useRef({ view, plan, box, mini: false });
  useLayoutEffect(() => {
    live.current.plan = plan;
    live.current.box = box;
    live.current.mini = mini && box !== null && (phone || box.width >= MINI_MAP_MIN_WIDTH);
  });
  const cornerOf = useCallback((withMini: boolean): Box => {
    const outer = stage.current?.getBoundingClientRect();
    const inner = controls.current?.getBoundingClientRect();
    if (!outer || !inner) return { width: 0, height: 0 };
    const width = Math.max(inner.width, withMini ? MINI_MAP_SIZE.width : 0);
    const above = withMini ? MINI_MAP_SIZE.height + MINI_MAP_GAP : 0;
    return {
      width: outer.right - inner.right + width + CORNER_ROOM,
      height: outer.bottom - inner.top + above + CORNER_ROOM,
    };
  }, []);

  const put = useCallback(
    (next: MapView, smooth = false) => {
      const { plan: shownPlan, box: shownBox } = live.current;
      if (!shownBox) return;
      const kept = keptInView(next, shownPlan, shownBox);
      live.current.view = kept;
      rememberMapView(place, kept);
      setGlides(smooth);
      setView(kept);
    },
    [place],
  );
  const see = useCallback(
    (ids: readonly string[], smooth = false) => {
      const { view: shown, plan: shownPlan, box: shownBox } = live.current;
      if (!shown || !shownBox) return;
      const spots = ids.flatMap((id) => shownPlan.spots.get(id) ?? []);
      const next = viewShowing(shown, spots, size, shownBox, cornerOf(live.current.mini));
      if (next !== shown) put(next, smooth);
    },
    [cornerOf, put, size],
  );

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () =>
      setBox((before) =>
        before?.width === element.clientWidth && before.height === element.clientHeight
          ? before
          : { width: element.clientWidth, height: element.clientHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const firstView = (shownBox: Box): MapView => {
    const viewBeside = (corner: Box) => startView(plan, shownBox, root.id, size, corner);
    if (mini && (phone || shownBox.width >= MINI_MAP_MIN_WIDTH)) {
      const corner = cornerOf(true);
      const beside = viewBeside(corner);
      const clear = !coversCard(live.current.plan, beside, shownBox, size, corner);
      if (clear) return beside;
      if (!miniMapChosen()) {
        startWithoutMiniMap(place);
        setMini(clear);
      }
    }
    return viewBeside(cornerOf(false));
  };
  const start = useEffectEvent((shownBox: Box) => {
    if (!live.current.view) put(rememberedMapView(place) ?? firstView(shownBox));
  });
  useLayoutEffect(() => {
    if (box && box.width > 0) start(box);
  }, [box]);

  const [known, setKnown] = useState(() => ({
    plan,
    ids: new Set(plan.spots.keys()),
    fresh: new Set<string>(),
  }));
  if (known.plan !== plan) {
    const ids = new Set(plan.spots.keys());
    setKnown({ plan, ids, fresh: new Set([...ids].filter((id) => !known.ids.has(id))) });
  }

  const anchor = useRef<{ id: string; x: number; y: number } | null>(null);
  const flipRef = useRef(flip);
  useLayoutEffect(() => {
    flipRef.current = flip;
  });
  const onFlip = useCallback((id: string) => {
    const spot = live.current.plan.spots.get(id);
    if (spot) anchor.current = { id, x: spot.x, y: spot.y };
    flipRef.current(id);
  }, []);
  const settle = useEffectEvent(() => {
    const from = anchor.current;
    anchor.current = null;
    const shown = live.current.view;
    const spot = from ? plan.spots.get(from.id) : undefined;
    if (!from || !spot || !shown) return;
    put({
      ...shown,
      x: shown.x + (from.x - spot.x) * shown.zoom,
      y: shown.y + (from.y - spot.y) * shown.zoom,
    });
    if (!isOpen(from.id)) return;
    const children = items.get(from.id)?.children.map((child) => child.id) ?? [];
    requestAnimationFrame(() => see([from.id, ...children], true));
  });
  useLayoutEffect(() => settle(), [plan]);

  const listed = [...items.values()];
  const selectedId =
    [panel?.current, panel?.root]
      .map((ref) => (ref == null ? undefined : listed.find((item) => item.ref === ref)?.id))
      .find((id) => id !== undefined) ?? null;
  const expose = useEffectEvent((id: string) => openPathTo(id));
  const revealId = reveal && items.has(reveal.id) ? reveal.id : null;
  const measured = box !== null;
  useLayoutEffect(() => {
    if (!measured) return;
    for (const id of [selectedId, revealId]) if (id !== null) expose(id);
  }, [selectedId, revealId, measured]);
  const selectedShown = selectedId !== null && plan.spots.has(selectedId) ? selectedId : null;
  const revealShown = revealId !== null && plan.spots.has(revealId) ? revealId : null;
  const width = box?.width;
  useLayoutEffect(() => {
    if (selectedShown !== null && width !== undefined) see([selectedShown]);
  }, [selectedShown, width, see]);
  useLayoutEffect(() => {
    if (revealShown === null || !measured) return;
    see([revealShown]);
  }, [revealShown, measured, see]);

  const gestures = useMapGestures({
    stage,
    current: () => live.current.view,
    put: (next) => put(next),
  });
  const step = (sign: 1 | -1) => {
    if (view && box)
      put(zoomedAt(view, zoomStep(view.zoom, sign), box.width / 2, box.height / 2), true);
  };
  const fit = () => {
    if (box) put(fittedView(plan, box), true);
  };

  const neighbour = (id: string, [across, down]: readonly [number, number]) => {
    const spot = plan.spots.get(id);
    if (!spot) return undefined;
    if (down < 0) return spot.parent ?? undefined;
    if (down > 0) return isOpen(id) ? items.get(id)?.children[0]?.id : undefined;
    const row = [...plan.spots.values()]
      .filter((other) => other.level === spot.level)
      .sort((a, b) => a.x - b.x);
    return row[row.findIndex((other) => other.id === id) + across]?.id;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || !view) return;
    if (target.closest("[data-map-tools]")) return;
    const way = arrowWays[event.key];
    const keys: Record<string, () => void> = {
      "+": () => step(1),
      "=": () => step(1),
      "-": () => step(-1),
      "0": fit,
    };
    const run = keys[event.key];
    if (run) {
      event.preventDefault();
      run();
      return;
    }
    if (!way) return;
    event.preventDefault();
    const id = target.closest<HTMLElement>("[data-map-card]")?.dataset["mapCard"];
    if (id === undefined) {
      put({ ...view, x: view.x - way[0] * PAN_STEP, y: view.y - way[1] * PAN_STEP });
      return;
    }
    const next = neighbour(id, way);
    if (next === undefined) return;
    see([next]);
    setReached(next);
    requestAnimationFrame(() => anchorOf(stage.current, next)?.focus({ preventScroll: true }));
    const ref = parseGoalRef(items.get(next)?.ref ?? "");
    if (ref && !phone) panel?.follow(ref);
  };
  const onFocus = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    const id = target.closest<HTMLElement>("[data-map-card]")?.dataset["mapCard"];
    if (id === undefined) return;
    setReached(id);
    if (target.matches(":focus-visible")) see([id]);
  };
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLElement>("[data-goal-open]");
    const ref = parseGoalRef(link?.dataset["goalOpen"] ?? "");
    if (!link || !ref || !isPlainClick(event)) return;
    event.preventDefault();
    link.focus({ preventScroll: true });
    panel?.open(ref);
  };

  const spots =
    view && box && plan.spots.size > DRAW_ALL_MAX
      ? spotsInView(plan, view, box, size)
      : [...plan.spots.values()];
  const wanted = reached ?? revealShown ?? selectedShown;
  const tabbableId = wanted !== null && plan.spots.has(wanted) ? wanted : root.id;
  const zoomText = format.percent((view?.zoom ?? 1) * 100);
  const divisionName = division.name;
  const showsMini = mini && view && box && (phone || box.width >= MINI_MAP_MIN_WIDTH);
  return (
    <div className="flex min-h-0 flex-1 md:p-4">
      <div
        ref={stage}
        tabIndex={0}
        role="region"
        aria-label={t`Map of ${divisionName} ${year}`}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onClick={onClick}
        {...gestures}
        className="relative min-h-0 min-w-0 flex-1 cursor-grab touch-none overflow-hidden select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:cursor-grabbing md:rounded-lg md:border"
      >
        {view ? (
          <div
            className={cn(
              "absolute top-0 left-0 origin-top-left",
              glides && "transition-transform duration-200 ease-out motion-reduce:transition-none",
            )}
            style={{
              width: plan.width,
              height: plan.height,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            }}
          >
            <Lines plan={plan} size={size} />
            {spots.map((spot) => {
              const item = items.get(spot.id);
              return item ? (
                <GoalMapCard
                  key={spot.id}
                  item={item}
                  division={division}
                  year={year}
                  x={spot.x}
                  y={spot.y}
                  size={size}
                  open={isOpen(spot.id)}
                  selected={spot.id === selectedId}
                  tabbable={spot.id === tabbableId}
                  fresh={known.fresh.has(spot.id)}
                  hrefTemplate={hrefTemplate}
                  onFlip={onFlip}
                />
              ) : null;
            })}
          </div>
        ) : null}
        {corner ? (
          <div data-map-tools="" className="absolute start-3 top-3 cursor-auto">
            {corner}
          </div>
        ) : null}
        <div
          data-map-tools=""
          className="absolute end-3 bottom-[calc(var(--shell-bottom-h)+0.75rem)] grid cursor-auto justify-items-end gap-2 md:bottom-3"
        >
          {showsMini ? (
            <MiniMap
              plan={plan}
              view={view}
              box={box}
              size={size}
              onMove={(x, y) =>
                put({
                  zoom: view.zoom,
                  x: box.width / 2 - x * view.zoom,
                  y: box.height / 2 - y * view.zoom,
                })
              }
            />
          ) : null}
          <div
            ref={controls}
            role="group"
            aria-label={t`Map controls`}
            className="flex items-center rounded-lg border bg-card p-0.5"
          >
            <ToolButton
              label={t`Mini map`}
              icon={MapIcon}
              pressed={mini}
              onClick={() => {
                rememberMiniMap(!mini);
                setMini(!mini);
              }}
            />
            <ToolButton
              label={t`Zoom out`}
              icon={MinusIcon}
              disabled={!view || view.zoom <= MIN_ZOOM}
              onClick={() => step(-1)}
            />
            <span className="w-11 text-center text-[0.8125rem] text-muted-foreground tabular-nums">
              {zoomText}
            </span>
            <ToolButton
              label={t`Zoom in`}
              icon={PlusIcon}
              disabled={!view || view.zoom >= MAX_ZOOM}
              onClick={() => step(1)}
            />
            <ToolButton label={t`Fit to screen`} icon={MaximizeIcon} onClick={fit} />
          </div>
        </div>
      </div>
    </div>
  );
}
