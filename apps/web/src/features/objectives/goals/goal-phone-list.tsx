import { useLingui } from "@lingui/react/macro";
import { memo, type ReactNode } from "react";

import {
  BranchToggle,
  hasScore,
  hasStates,
  NodeActions,
  NodeIcon,
  NodeStates,
  NodeTitle,
  PicFaces,
  useFigureText,
  useNodeName,
} from "@/features/objectives/goals/goal-row-parts";
import type { GoalNode } from "@/features/objectives/goals/goal-tree";
import type { GoalTable } from "@/features/objectives/goals/use-goal-table";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { ProgressBar } from "@/shared/display/progress-bar";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const INDENT_REM = 0.75;

type ItemProps = {
  node: GoalNode;
  level: number;
  open: boolean;
  year: number;
  withDivision: boolean;
  hrefTemplate: string;
  onToggle: (node: GoalNode, open: boolean) => void;
};

const GoalItem = memo(function GoalItem({
  node,
  level,
  open,
  year,
  withDivision,
  hrefTemplate,
  onToggle,
}: ItemProps) {
  const { t } = useLingui();
  const format = useFormat();
  const name = useNodeName()(node);
  const figure = useFigureText()(node);
  const weightText =
    node.kind === "kpi" && !node.kpi.monitoring ? format.percent(node.kpi.weight) : null;
  const meta = [
    withDivision && (node.kind === "mission" || (node.kind === "kpi" && level === 0))
      ? node.division.name
      : null,
    figure || null,
  ].filter((part) => part !== null);
  return (
    <li
      data-kind={node.kind}
      className="relative flex items-start border-b pe-1"
      style={{ paddingInlineStart: `${level * INDENT_REM}rem` }}
    >
      <BranchToggle node={node} open={open} onToggle={onToggle} className="mt-1 size-11" />
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1 py-3">
        <span className="flex items-start gap-2 text-sm [&_a]:after:absolute [&_a]:after:inset-0">
          <NodeIcon node={node} className="mt-0.5" />
          <NodeTitle node={node} selected={false} tabbable hrefTemplate={hrefTemplate} />
        </span>
        {hasStates(node) ? (
          <span className="flex flex-wrap gap-2">
            <NodeStates node={node} />
          </span>
        ) : null}
        {hasScore(node) ? (
          <ProgressBar value={node.achievement} label={t`Achievement of ${name}`} />
        ) : null}
        {meta.length > 0 || node.kind === "kpi" ? (
          <span className="flex items-end justify-between gap-3 text-[0.8125rem] text-muted-foreground tabular-nums">
            <span className="grid min-w-0 [overflow-wrap:anywhere]">
              {meta.map((part) => (
                <span key={part}>{part}</span>
              ))}
              {weightText ? <span>{t`Weight ${weightText}`}</span> : null}
            </span>
            {node.kind === "kpi" ? <PicFaces people={node.kpi.pics} /> : null}
          </span>
        ) : null}
      </div>
      <span className="relative z-1 mt-1 min-w-11 shrink-0">
        <NodeActions node={node} year={year} add={false} className="size-11" />
      </span>
    </li>
  );
});

export function GoalPhoneList({
  table,
  year,
  withDivision,
  hrefTemplate,
  onToggle,
  statusOf,
}: {
  table: GoalTable;
  year: number;
  withDivision: boolean;
  hrefTemplate: string;
  onToggle: (node: GoalNode, open: boolean) => void;
  statusOf: (node: GoalNode) => ReactNode;
}) {
  const { t } = useLingui();
  return (
    <ul className="-mx-4" aria-label={t`Division goals`}>
      {table.lines.flatMap(({ node, level, open, key }) => {
        const status = open && node.kind === "division" ? statusOf(node) : null;
        const item = (
          <GoalItem
            key={key}
            node={node}
            level={level}
            open={open}
            year={year}
            withDivision={withDivision}
            hrefTemplate={hrefTemplate}
            onToggle={onToggle}
          />
        );
        return status
          ? [
              item,
              <li
                key={`${key}/status`}
                className="flex min-h-11 items-center border-b px-4 text-sm"
              >
                {status}
              </li>,
            ]
          : [item];
      })}
    </ul>
  );
}

export function GoalPhonePending() {
  return (
    <div className="-mx-4" aria-hidden="true">
      {[0, 1, 2, 2, 1, 2].map((level, index) => (
        <div
          key={index}
          className={cn("grid gap-3 border-b py-3 pe-12", level === 2 ? "h-27" : "h-17")}
          style={{ paddingInlineStart: `${level * INDENT_REM + 2.75}rem` }}
        >
          <SkeletonBlock className="h-5 w-4/5" />
          <SkeletonBlock className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}
