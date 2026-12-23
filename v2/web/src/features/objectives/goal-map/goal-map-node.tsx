import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Handle, Position, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangleIcon, ArchiveIcon, ClockIcon, MinusIcon, PlusIcon } from "lucide-react";
import { createContext, memo, use, type FocusEvent, type ReactNode } from "react";

import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Objective } from "@/api/generated/model/objective";
import { Button } from "@/components/ui/button";
import { Achievement, ObjectiveRisk } from "@/features/objectives/components/objective-cells";
import type {
  GoalLayoutNode,
  KpiTreeNode,
  MissionTreeNode,
  ObjectiveTreeNode,
  VisionTreeNode,
} from "@/features/objectives/goal-map/layout";
import type { GoalCard } from "@/features/objectives/goal-map/motion";
import { monitoringLabel } from "@/features/objectives/labels";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskStatusBadge, riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type GoalMapActions = {
  canAddMission: boolean;
  canAddObjective: boolean;
  canAddKpi: (objective: Objective) => boolean;
  onAddMission: ((divisionId: string) => void) | undefined;
  onAddObjective: ((missionId: string) => void) | undefined;
  onAddKpi: ((objectiveId: string) => void) | undefined;
  onObjectiveClick: ((objectiveId: string) => void) | undefined;
  onToggle: (nodeId: string) => void;
  onFocus: (nodeId: string, target: Element) => void;
};

export const GoalMapActionsContext = createContext<GoalMapActions | null>(null);

export type GoalFlowNode = Node<{ layout: GoalLayoutNode; leaving: boolean }, "goal">;

const zIndexWhileFading = 0;
const zIndexSettled = 1;

export function toGoalFlowNodes(cards: readonly GoalCard[]): GoalFlowNode[] {
  return cards.map(({ node, y, opacity, leaving }) => ({
    id: node.id,
    type: "goal",
    position: { x: node.x, y },
    width: node.width,
    ...(node.measured ? { measured: { width: node.width, height: node.height } } : {}),
    data: { layout: node, leaving },
    style: { pointerEvents: leaving ? "none" : "all", opacity },
    zIndex: opacity < 1 ? zIndexWhileFading : zIndexSettled,
    draggable: false,
    selectable: false,
    connectable: false,
    focusable: false,
  }));
}

export function toGoalFlowEdges(cards: readonly GoalCard[]): Edge[] {
  return cards.flatMap(({ node, opacity }) =>
    node.parentId === null
      ? []
      : [
          {
            id: `${node.parentId}->${node.id}`,
            source: node.parentId,
            target: node.id,
            type: "smoothstep",
            style: { opacity },
            selectable: false,
            focusable: false,
          },
        ],
  );
}

const iconButtonClass = "nopan pointer-coarse:size-11";

function useActions(): GoalMapActions {
  const actions = use(GoalMapActionsContext);
  if (!actions) throw new Error("GoalMapActionsContext missing");
  return actions;
}

const headerLineClass = "top-[26px]! pointer-coarse:top-[34px]!";
const headerRoomForFoldButton = "pe-1.5 pointer-coarse:pe-4";

function useChildCountLabel(node: GoalLayoutNode): string {
  const { t } = useLingui();
  const format = useFormat();
  const count = format.number(node.childCount);
  switch (node.kind) {
    case "vision":
      return `${t`Missions`}: ${count}`;
    case "mission":
      return `${t`Objectives`}: ${count}`;
    default:
      return `${t`KPIs`}: ${count}`;
  }
}

function FoldButton({ node, label }: { node: GoalLayoutNode; label: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const actions = useActions();
  const name = `${label} · ${useChildCountLabel(node)}`;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      className={cn(
        "nopan absolute inset-e-0 z-1 w-auto min-w-7 translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 font-numeric text-xs tabular-nums rtl:-translate-x-1/2 pointer-coarse:h-11 pointer-coarse:min-w-11",
        headerLineClass,
      )}
      aria-expanded={!node.collapsed}
      aria-label={node.collapsed ? t`Expand ${name}` : t`Collapse ${name}`}
      onClick={() => actions.onToggle(node.id)}
    >
      {node.collapsed ? format.number(node.childCount) : <MinusIcon aria-hidden="true" />}
    </Button>
  );
}

function headerClass(node: GoalLayoutNode, align: "items-center" | "items-start"): string {
  return cn(
    "flex min-h-7 gap-1 pointer-coarse:min-h-11",
    align,
    node.childCount > 0 && headerRoomForFoldButton,
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      className={iconButtonClass}
      aria-label={label}
      onClick={onClick}
    >
      <PlusIcon aria-hidden="true" />
    </Button>
  );
}

function NodeFrame({
  node,
  name,
  foldLabel = name,
  children,
}: {
  node: GoalLayoutNode;
  name: string;
  foldLabel?: string;
  children: ReactNode;
}) {
  const actions = useActions();
  const onFocus = (event: FocusEvent<HTMLDivElement>) => actions.onFocus(node.id, event.target);
  return (
    <div
      role="group"
      aria-label={name}
      onFocus={onFocus}
      className="relative grid w-full grid-cols-[minmax(0,1fr)] content-start gap-2 rounded-xl border bg-card p-3 text-card-foreground"
    >
      {node.depth > 0 ? (
        <Handle
          type="target"
          position={Position.Left}
          isConnectable={false}
          className={cn("opacity-0", headerLineClass)}
        />
      ) : null}
      {children}
      {node.kind === "kpi" ? null : (
        <Handle
          type="source"
          position={Position.Right}
          isConnectable={false}
          className={cn("opacity-0", headerLineClass)}
        />
      )}
      {node.childCount > 0 ? <FoldButton node={node} label={foldLabel} /> : null}
    </div>
  );
}

function VisionNode({ node, item }: { node: GoalLayoutNode; item: VisionTreeNode }) {
  const { t } = useLingui();
  const actions = useActions();
  const label = t`Vision`;
  const onAdd = actions.onAddMission;
  return (
    <NodeFrame node={node} name={label}>
      <div className={headerClass(node, "items-center")}>
        <span className="flex-1 font-heading text-sm font-semibold">{label}</span>
        {actions.canAddMission && onAdd ? (
          <AddButton label={t`Add mission`} onClick={() => onAdd(item.divisionId)} />
        ) : null}
      </div>
      <p className="line-clamp-3 text-sm [overflow-wrap:anywhere] text-muted-foreground">
        {item.text ?? "–"}
      </p>
    </NodeFrame>
  );
}

function MissionNode({ node, item }: { node: GoalLayoutNode; item: MissionTreeNode }) {
  const { t } = useLingui();
  const format = useFormat();
  const actions = useActions();
  const { mission, summary } = item;
  const number = mission.number;
  const text = mission.text;
  const name = text;
  const label = number === null ? text : t`Mission ${number}`;
  const onAdd = actions.onAddObjective;
  const count = summary?.objective_count ?? item.children.length;
  const late = summary?.objective_risk.late ?? 0;
  const atRisk = summary?.objective_risk.at_risk ?? 0;
  const countText = format.number(count);
  const lateText = format.number(late);
  const atRiskText = format.number(atRisk);
  const achievement = summary?.achievement ?? null;
  return (
    <NodeFrame node={node} name={number === null ? text : `${label} · ${text}`} foldLabel={label}>
      <div className={headerClass(node, "items-center")}>
        <span className="min-w-0 flex-1">
          {number === null ? (
            <StatusBadge tone="neutral" icon={ArchiveIcon}>
              {t`Archived`}
            </StatusBadge>
          ) : (
            <span className="font-numeric font-heading text-sm font-semibold tabular-nums">
              {label}
            </span>
          )}
        </span>
        {actions.canAddObjective && onAdd && number !== null ? (
          <AddButton label={t`Create objective`} onClick={() => onAdd(mission.id)} />
        ) : null}
      </div>
      <p className="line-clamp-2 text-sm [overflow-wrap:anywhere]">{text}</p>
      {summary && count > 0 ? (
        <ProgressBar value={achievement} label={t`Achievement of ${name}`} />
      ) : null}
      {late > 0 || atRisk > 0 ? (
        <div className="flex flex-col items-start gap-1">
          {late > 0 ? (
            <StatusBadge tone="late" icon={ClockIcon}>
              {t`${lateText} of ${countText} late`}
            </StatusBadge>
          ) : null}
          {atRisk > 0 ? (
            <StatusBadge tone="at_risk" icon={AlertTriangleIcon}>
              {t`${atRiskText} of ${countText} at risk`}
            </StatusBadge>
          ) : null}
        </div>
      ) : null}
    </NodeFrame>
  );
}

function ObjectiveNode({ node, item }: { node: GoalLayoutNode; item: ObjectiveTreeNode }) {
  const { t } = useLingui();
  const actions = useActions();
  const { objective } = item;
  const onClick = actions.onObjectiveClick;
  const onAdd = actions.onAddKpi;
  return (
    <NodeFrame node={node} name={objective.name}>
      <div className={headerClass(node, "items-start")}>
        {onClick ? (
          <button
            type="button"
            onClick={() => onClick(objective.id)}
            className="nopan line-clamp-2 min-w-0 flex-1 rounded-sm text-start text-sm font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
          >
            {objective.name}
          </button>
        ) : (
          <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">
            {objective.name}
          </span>
        )}
        {onAdd && actions.canAddKpi(objective) ? (
          <AddButton label={t`Add KPI`} onClick={() => onAdd(objective.id)} />
        ) : null}
      </div>
      <Achievement objective={objective} />
      <div className="flex">
        <ObjectiveRisk objective={objective} />
      </div>
    </NodeFrame>
  );
}

function KpiRiskMarker({ kpi }: { kpi: KpiSummary }) {
  const { i18n } = useLinguiRuntime();
  if (kpi.monitoring)
    return <span className="text-sm text-muted-foreground">{i18n._(monitoringLabel)}</span>;
  if (kpi.risk_status === "late" || kpi.risk_status === "at_risk")
    return <RiskStatusBadge status={kpi.risk_status} />;
  return (
    <span className="text-sm text-muted-foreground">
      {i18n._(riskStatusLabels[kpi.risk_status])}
    </span>
  );
}

function KpiNode({ node, item }: { node: GoalLayoutNode; item: KpiTreeNode }) {
  const { t } = useLingui();
  const { kpi } = item;
  const name = kpi.name;
  return (
    <NodeFrame node={node} name={name}>
      <p className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{name}</p>
      {kpi.monitoring ? null : (
        <ProgressBar value={kpi.achievement} label={t`Achievement of ${name}`} />
      )}
      <div className="flex">
        <KpiRiskMarker kpi={kpi} />
      </div>
    </NodeFrame>
  );
}

function GoalNodeContent({ node }: { node: GoalLayoutNode }) {
  const item = node.item;
  switch (item.kind) {
    case "vision":
      return <VisionNode node={node} item={item} />;
    case "mission":
      return <MissionNode node={node} item={item} />;
    case "objective":
      return <ObjectiveNode node={node} item={item} />;
    case "kpi":
      return <KpiNode node={node} item={item} />;
  }
}

export const GoalNode = memo(
  function GoalNode({ data }: NodeProps<GoalFlowNode>) {
    return (
      <div inert={data.leaving}>
        <GoalNodeContent node={data.layout} />
      </div>
    );
  },
  (before, after) =>
    before.data.layout === after.data.layout && before.data.leaving === after.data.leaving,
);
