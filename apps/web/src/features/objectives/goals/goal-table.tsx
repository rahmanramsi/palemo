import { useLingui } from "@lingui/react/macro";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { memo, useState, type MouseEvent, type ReactNode } from "react";

import type { GoalSortKey } from "@/features/objectives/goals/goal-search";
import {
  BranchToggle,
  hasScore,
  NodeActions,
  NodeIcon,
  NodeStates,
  NodeTitle,
  PicLinks,
  useFigureText,
  useNodeName,
} from "@/features/objectives/goals/goal-row-parts";
import { goalNodeRefText, isBranch, type GoalNode } from "@/features/objectives/goals/goal-tree";
import type { GoalTable as Table } from "@/features/objectives/goals/use-goal-table";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { ProgressBar } from "@/shared/display/progress-bar";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const ACTIONS_AT_ONCE_MAX = 200;
const INDENT_REM = 1.5;

const cellClass = "h-11 border-b px-3 py-1.5 align-middle";
const quietClass =
  "size-8 pointer-coarse:size-11 pointer-fine:not-aria-expanded:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100";

type RowProps = {
  node: GoalNode;
  level: number;
  open: boolean;
  selected: boolean;
  tabbable: boolean;
  year: number;
  withDivision: boolean;
  withActions: boolean;
  hrefTemplate: string;
  onToggle: (node: GoalNode, open: boolean) => void;
};

const GoalRow = memo(function GoalRow({
  node,
  level,
  open,
  selected,
  tabbable,
  year,
  withDivision,
  withActions,
  hrefTemplate,
  onToggle,
}: RowProps) {
  const { t } = useLingui();
  const format = useFormat();
  const name = useNodeName()(node);
  const figure = useFigureText()(node);
  const [reached, setReached] = useState(false);
  const branch = isBranch(node);
  const openable = goalNodeRefText(node) !== null;
  const count = node.children.length;
  const press = (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as Element;
    if (event.defaultPrevented || !event.currentTarget.contains(target)) return;
    if (target.closest("a, button") || window.getSelection()?.toString()) return;
    if (openable)
      event.currentTarget
        .querySelector("a[data-goal-title]")
        ?.dispatchEvent(new window.MouseEvent("click", mouseInitOf(event)));
    else onToggle(node, !open);
  };
  return (
    <tr
      role="row"
      aria-level={level + 1}
      aria-expanded={branch ? open : undefined}
      aria-selected={selected}
      data-kind={node.kind}
      onClick={press}
      onPointerEnter={() => setReached(true)}
      onFocus={() => setReached(true)}
      className={cn(
        "group/row bg-(--tint)",
        openable && "cursor-pointer",
        selected
          ? "[--tint:var(--selected)]"
          : "[--tint:transparent] pointer-fine:hover:[--tint:color-mix(in_oklab,var(--muted)_50%,transparent)]",
      )}
    >
      <th
        scope="row"
        role="rowheader"
        className={cn(
          cellClass,
          "sticky start-0 z-1 has-[[data-goal-title]:focus-visible]:outline-2 has-[[data-goal-title]:focus-visible]:-outline-offset-2 has-[[data-goal-title]:focus-visible]:outline-ring bg-[linear-gradient(var(--tint),var(--tint)),linear-gradient(var(--background),var(--background))] ps-1 text-start font-normal",
        )}
      >
        <span
          className="flex min-w-0 items-center gap-1.5"
          style={{ paddingInlineStart: `${level * INDENT_REM}rem` }}
        >
          <BranchToggle
            node={node}
            open={open}
            onToggle={onToggle}
            className="size-6 pointer-coarse:size-11 pointer-coarse:-my-1.5 pointer-coarse:-ms-2.5"
          />
          <NodeIcon node={node} />
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 ps-0.5">
            <NodeTitle
              node={node}
              selected={selected}
              tabbable={tabbable}
              hrefTemplate={hrefTemplate}
            />
            <NodeStates node={node} />
          </span>
          {count > 0 ? (
            <span
              aria-hidden="true"
              className="shrink-0 text-[0.8125rem] text-muted-foreground tabular-nums"
            >
              {format.number(count)}
            </span>
          ) : null}
        </span>
      </th>
      <td role="gridcell" className={cellClass}>
        {hasScore(node) ? (
          <ProgressBar
            value={node.achievement}
            label={t`Achievement of ${name}`}
            className="*:last:shrink *:last:whitespace-normal *:last:[overflow-wrap:anywhere]"
          />
        ) : null}
      </td>
      <td role="gridcell" className={cn(cellClass, "text-end tabular-nums")}>
        {node.kind === "kpi" && !node.kpi.monitoring ? format.percent(node.kpi.weight) : null}
      </td>
      <td role="gridcell" className={cellClass}>
        {figure ? (
          <span
            title={figure}
            className={cn(
              "line-clamp-3 tabular-nums [overflow-wrap:anywhere]",
              node.kind !== "kpi" && "text-[0.8125rem] text-muted-foreground",
            )}
          >
            {figure}
          </span>
        ) : null}
      </td>
      <td role="gridcell" className={cellClass}>
        {node.kind === "kpi" ? (
          <PicLinks
            people={node.kpi.pics}
            divisionId={node.division.id}
            hrefTemplate={hrefTemplate}
          />
        ) : null}
      </td>
      {withDivision ? (
        <td role="gridcell" className={cn(cellClass, "pe-1")}>
          {node.kind === "division" || node.kind === "person" ? null : (
            <span className="block truncate text-muted-foreground" title={node.division.name}>
              {node.division.name}
            </span>
          )}
        </td>
      ) : null}
      <td role="gridcell" className={cn(cellClass, "px-1")}>
        {withActions || reached ? (
          <span className="relative z-1 flex justify-end">
            <NodeActions node={node} year={year} add className={quietClass} />
          </span>
        ) : null}
      </td>
    </tr>
  );
});

const mouseInitOf = ({ ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): MouseEventInit => ({
  bubbles: true,
  cancelable: true,
  ctrlKey,
  metaKey,
  shiftKey,
  altKey,
});

type Column = { id: string; label: string; width?: string; sort?: GoalSortKey; end?: boolean };

function useColumns(withDivision: boolean): Column[] {
  const { t } = useLingui();
  return [
    { id: "name", label: t`Name`, sort: "name" },
    { id: "achievement", label: t`Achievement`, width: "9rem", sort: "achievement" },
    {
      id: "weight",
      label: t`Weight`,
      width: withDivision ? "5rem" : "5.5rem",
      sort: "weight",
      end: true,
    },
    { id: "actual", label: t`Actual and target`, width: withDivision ? "11rem" : "12rem" },
    { id: "pic", label: t`PIC`, width: withDivision ? "8rem" : "8.5rem" },
    ...(withDivision
      ? [{ id: "division", label: t`Division`, width: "10.5rem", sort: "division" } as const]
      : []),
    { id: "actions", label: t`Actions`, width: "5rem" },
  ];
}

function HeadCell({ column, table }: { column: Column; table: Pick<Table, "sort" | "sortBy"> }) {
  const { sort, end = false, label } = column;
  const active = sort !== undefined && table.sort?.by === sort ? table.sort : null;
  const Arrow = active?.descending ? ArrowDownIcon : ArrowUpIcon;
  const arrow = (
    <span className="size-3.5 shrink-0">
      {active ? <Arrow aria-hidden="true" className="size-3.5" /> : null}
    </span>
  );
  return (
    <th
      role="columnheader"
      scope="col"
      aria-sort={active ? (active.descending ? "descending" : "ascending") : undefined}
      className={cn(
        "sticky top-0 h-9 border-b bg-background px-3 text-[0.8125rem] font-normal text-muted-foreground pointer-coarse:h-11",
        column.id === "name" ? "start-0 z-4" : "z-3",
        end ? "text-end" : "text-start",
      )}
    >
      {column.id === "actions" ? (
        <span className="sr-only">{label}</span>
      ) : sort ? (
        <button
          type="button"
          className={cn(
            "-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11 pointer-fine:hover:bg-muted pointer-fine:hover:text-foreground",
            active && "text-foreground",
          )}
          onClick={() => table.sortBy(sort)}
        >
          {end ? arrow : null}
          {label}
          {end ? null : arrow}
        </button>
      ) : (
        label
      )}
    </th>
  );
}

const minWidthOf = (withDivision: boolean) => `max(${withDivision ? 66 : 60}rem, 100cqw - 2rem)`;

const skeletonRows = [0, 1, 2, 2, 1, 2, 0, 1, 2, 2];

export function GoalTableFrame({
  table,
  withDivision,
  children,
}: {
  table: Pick<Table, "sort" | "sortBy">;
  withDivision: boolean;
  children: (columnCount: number) => ReactNode;
}) {
  const { t } = useLingui();
  const columns = useColumns(withDivision);
  return (
    <table
      role="treegrid"
      aria-label={t`Division goals`}
      style={{ minWidth: minWidthOf(withDivision) }}
      className="w-full table-fixed border-separate border-spacing-0 text-sm"
    >
      <colgroup>
        {columns.map((column) => (
          <col key={column.id} style={column.width ? { width: column.width } : undefined} />
        ))}
      </colgroup>
      <thead>
        <tr role="row">
          {columns.map((column) => (
            <HeadCell key={column.id} column={column} table={table} />
          ))}
        </tr>
      </thead>
      <tbody>{children(columns.length)}</tbody>
    </table>
  );
}

export function GoalTableRows({
  table,
  selected,
  activeKey,
  year,
  withDivision,
  hrefTemplate,
  onToggle,
  statusOf,
  columnCount,
}: {
  table: Table;
  selected: string | null;
  activeKey: string | null;
  year: number;
  withDivision: boolean;
  hrefTemplate: string;
  onToggle: (node: GoalNode, open: boolean) => void;
  statusOf: (node: GoalNode) => ReactNode;
  columnCount: number;
}) {
  const withActions = table.lines.length <= ACTIONS_AT_ONCE_MAX;
  return table.lines.flatMap(({ node, level, open, key }) => {
    const status = open && node.kind === "division" ? statusOf(node) : null;
    const row = (
      <GoalRow
        key={key}
        node={node}
        level={level}
        open={open}
        selected={selected !== null && goalNodeRefText(node) === selected}
        tabbable={key === activeKey}
        year={year}
        withDivision={withDivision}
        withActions={withActions}
        hrefTemplate={hrefTemplate}
        onToggle={onToggle}
      />
    );
    return status
      ? [
          row,
          <tr key={`${key}/status`} role="row" aria-level={level + 2}>
            <td role="gridcell" colSpan={columnCount} className={cn(cellClass, "ps-16")}>
              <span className="sticky start-16 inline-flex min-h-8 items-center">{status}</span>
            </td>
          </tr>,
        ]
      : [row];
  });
}

export function GoalTablePending({ columnCount }: { columnCount: number }) {
  return skeletonRows.map((level, index) => (
    <tr key={index} aria-hidden="true">
      <td className={cn(cellClass, "ps-1")}>
        <div style={{ paddingInlineStart: `${level * INDENT_REM + 1.875}rem` }}>
          <SkeletonBlock className="h-4 w-3/5" />
        </div>
      </td>
      <td className={cellClass}>
        <SkeletonBlock className="h-4 w-full" />
      </td>
      <td className={cellClass} colSpan={columnCount - 2} />
    </tr>
  ));
}
