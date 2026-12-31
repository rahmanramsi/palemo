import "@xyflow/react/dist/style.css";

import { useLingui } from "@lingui/react/macro";
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type NodeTypes,
  type OnNodesChange,
} from "@xyflow/react";
import { ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import type { Division } from "@/api/generated/model/division";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";
import { Button } from "@/components/ui/button";
import {
  GoalMapActionsContext,
  GoalNode,
  type GoalFlowNode,
  toGoalFlowEdges,
  toGoalFlowNodes,
  type GoalMapActions,
} from "@/features/objectives/goal-map/goal-map-node";
import {
  ancestorIdsOf,
  buildGoalTree,
  collapsedGoalNodes,
  goalMapAttributionStrip,
  goalMapNodeArea,
  goalNodeId,
  initialGoalViewport,
  isRectInView,
  layoutGoalMap,
  revealChildrenViewport,
  toggleCollapsed,
  withMeasuredHeights,
  type GoalLayout,
  type GoalNodeHeights,
} from "@/features/objectives/goal-map/layout";
import type { AddedKpi } from "@/features/objectives/goal-map/kpi-return";
import {
  useGoalMapMotion,
  type GoalMapReveal,
} from "@/features/objectives/goal-map/use-goal-map-motion";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type GoalMapProps = {
  division: Pick<Division, "id" | "vision" | "missions">;
  objectives: readonly Objective[];
  missionSummary?: readonly MissionSummaryItem[] | undefined;
  addedKpi?: AddedKpi | null;
  addingMission?: boolean;
  canAddMission: boolean;
  canAddObjective: boolean;
  canAddKpi: (objective: Objective) => boolean;
  onAddMission?: (divisionId: string) => void;
  onAddObjective?: (missionId: string) => void;
  onAddKpi?: (objectiveId: string) => void;
  zoomSlot?: HTMLElement | null;
  className?: string | undefined;
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.5;

const nodeTypes: NodeTypes = { goal: GoalNode };

const silentAriaLabels = {
  "node.a11yDescription.default": "",
  "node.a11yDescription.keyboardDisabled": "",
  "node.a11yDescription.ariaLiveMessage": () => "",
  "edge.a11yDescription.default": "",
};

const flowClassName = cn(
  "[--xy-background-color:transparent] [--xy-edge-stroke:var(--color-border)] [--xy-node-border-radius:var(--radius)]",
  String.raw`[&_.react-flow\_\_renderer]:h-[calc(100%_-_var(--goal-map-strip))]! [&_.react-flow\_\_renderer]:overflow-hidden`,
  String.raw`[&_.react-flow\_\_attribution]:leading-4`,
);

const flowStyle = { "--goal-map-strip": `${goalMapAttributionStrip}px` } as CSSProperties;

type FoldState = { toggled: ReadonlySet<string>; reveal: GoalMapReveal | null };

function isOutside(target: Element, container: Element | null): boolean {
  if (!container) return false;
  const inner = target.getBoundingClientRect();
  const outer = container.getBoundingClientRect();
  return (
    inner.right <= outer.left ||
    inner.left >= outer.right ||
    inner.bottom <= outer.top ||
    inner.top >= outer.bottom
  );
}

function ZoomControls({ onZoomOut, onZoomIn }: { onZoomOut: () => void; onZoomIn: () => void }) {
  const { t } = useLingui();
  const format = useFormat();
  const { zoom } = useViewport();
  return (
    <span className="flex items-center text-muted-foreground">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Zoom out`}
        disabled={zoom <= MIN_ZOOM}
        focusableWhenDisabled
        onClick={onZoomOut}
      >
        <ZoomOutIcon aria-hidden="true" />
      </Button>
      <span className="w-11 text-center text-[0.8125rem] tabular-nums">
        {format.percent(Math.round(zoom * 100))}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Zoom in`}
        disabled={zoom >= MAX_ZOOM}
        focusableWhenDisabled
        onClick={onZoomIn}
      >
        <ZoomInIcon aria-hidden="true" />
      </Button>
    </span>
  );
}

function GoalMapCanvas(props: GoalMapProps) {
  const { t } = useLingui();
  const flow = useReactFlow<GoalFlowNode, Edge>();
  const containerRef = useRef<HTMLDivElement>(null);
  const [{ toggled, reveal }, setFolds] = useState<FoldState>({
    toggled: new Set(),
    reveal: null,
  });
  const [heights, setHeights] = useState<GoalNodeHeights>(new Map());
  const [missionCountBeforeAdd, setMissionCountBeforeAdd] = useState<number | null>(null);

  const [addedKpiToShow, setAddedKpiToShow] = useState(props.addedKpi ?? null);

  const { division, missionSummary, objectives } = props;
  const tree = useMemo(
    () =>
      buildGoalTree({
        divisionId: division.id,
        vision: division.vision,
        missions: division.missions,
        missionSummary,
        objectives,
      }),
    [division.id, division.vision, division.missions, missionSummary, objectives],
  );
  const collapsed = useMemo(() => collapsedGoalNodes(tree, toggled), [tree, toggled]);
  const layout = useMemo(() => layoutGoalMap(tree, collapsed, heights), [tree, collapsed, heights]);

  const toggle = (id: string) =>
    setFolds({
      toggled: toggleCollapsed(toggled, id),
      reveal: collapsed.has(id) ? { parentId: id } : null,
    });

  const missionCount = tree.children.length;
  if (missionCountBeforeAdd === null) {
    if (props.addingMission) setMissionCountBeforeAdd(missionCount);
  } else if (missionCount > missionCountBeforeAdd) {
    setMissionCountBeforeAdd(missionCount);
    if (collapsed.has(tree.id)) toggle(tree.id);
  } else if (!props.addingMission) {
    setMissionCountBeforeAdd(null);
  }

  if (addedKpiToShow) {
    const kpiNodeId = goalNodeId.kpi(addedKpiToShow.kpiId);
    const objectiveNodeId = goalNodeId.objective(addedKpiToShow.objectiveId);
    const ancestors = ancestorIdsOf(tree, kpiNodeId);
    if (ancestors.at(-1) === objectiveNodeId) {
      setAddedKpiToShow(null);
      setFolds({
        toggled: ancestors.filter((id) => collapsed.has(id)).reduce(toggleCollapsed, toggled),
        reveal: { parentId: objectiveNodeId, childId: kpiNodeId },
      });
    }
  }

  const containerSize = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const area = goalMapNodeArea({ width: rect.width, height: rect.height });
    return area.height > 0 ? area : null;
  };

  const { cards, stopPan } = useGoalMapMotion({
    layout,
    reveal,
    openingViewport: (opening: GoalLayout) => {
      const container = containerSize();
      const root = opening.nodes[0];
      if (!container || !root) return null;
      return initialGoalViewport({ content: opening, container, focus: root });
    },
    revealViewport: (revealed: GoalLayout, { parentId, childId }: GoalMapReveal) => {
      const container = containerSize();
      const parent = revealed.nodes.find((n) => n.id === parentId);
      if (!container || !parent) return null;
      return revealChildrenViewport({
        viewport: flow.getViewport(),
        container,
        parent,
        children: revealed.nodes.filter((n) =>
          childId ? n.id === childId : n.parentId === parentId,
        ),
      });
    },
  });
  const nodes = toGoalFlowNodes(cards);
  const edges = toGoalFlowEdges(cards);

  const rememberHeights: OnNodesChange<GoalFlowNode> = (changes) => {
    const measured = changes
      .getByType("dimensions")
      .flatMap(({ id, dimensions }) => (dimensions ? [{ id, height: dimensions.height }] : []));
    setHeights((known) => withMeasuredHeights(known, measured));
  };

  const turnNativeScrollIntoPan = () => {
    const scroller = containerRef.current?.querySelector(".react-flow__renderer");
    if (!scroller || (scroller.scrollLeft === 0 && scroller.scrollTop === 0)) return;
    const { scrollLeft, scrollTop } = scroller;
    scroller.scrollTo({ left: 0, top: 0, behavior: "instant" });
    stopPan();
    const viewport = flow.getViewport();
    void flow.setViewport({
      x: viewport.x - scrollLeft,
      y: viewport.y - scrollTop,
      zoom: viewport.zoom,
    });
  };

  const actions: GoalMapActions = {
    canAddMission: props.canAddMission,
    canAddObjective: props.canAddObjective,
    canAddKpi: props.canAddKpi,
    onAddMission: props.onAddMission,
    onAddObjective: props.onAddObjective,
    onAddKpi: props.onAddKpi,
    onToggle: toggle,
    onFocus: (id, target) => {
      const byKeyboard = target.matches(":focus-visible");
      if (!byKeyboard && !isOutside(target, containerRef.current)) return;
      turnNativeScrollIntoPan();
      const container = containerSize();
      const node = layout.nodes.find((n) => n.id === id);
      if (!container || !node) return;
      const viewport = flow.getViewport();
      if (isRectInView(node, viewport, container)) return;
      stopPan();
      void flow.setCenter(node.x + node.width / 2, node.y + node.height / 2, {
        zoom: viewport.zoom,
      });
    },
  };

  const zoomBy = (zoom: typeof flow.zoomIn) => {
    stopPan();
    void zoom();
  };

  return (
    <>
      {props.zoomSlot
        ? createPortal(
            <ZoomControls
              onZoomOut={() => zoomBy(flow.zoomOut)}
              onZoomIn={() => zoomBy(flow.zoomIn)}
            />,
            props.zoomSlot,
          )
        : null}
      <div
        ref={containerRef}
        onScrollCapture={turnNativeScrollIntoPan}
        onWheelCapture={stopPan}
        className={cn("overflow-hidden rounded-lg border bg-muted/30", props.className)}
      >
        <GoalMapActionsContext value={actions}>
          <ReactFlow<GoalFlowNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={rememberHeights}
            onMoveStart={(event) => {
              if (event) stopPan();
            }}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            zoomOnDoubleClick={false}
            disableKeyboardA11y
            ariaLabelConfig={silentAriaLabels}
            aria-label={t`Map`}
            className={flowClassName}
            style={flowStyle}
          />
        </GoalMapActionsContext>
      </div>
    </>
  );
}

export default function GoalMap(props: GoalMapProps) {
  return (
    <ReactFlowProvider>
      <GoalMapCanvas {...props} />
    </ReactFlowProvider>
  );
}
