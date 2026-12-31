import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { ChevronUpIcon, PlusIcon } from "lucide-react";
import { memo } from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import { Button } from "@/components/ui/button";
import { useObjectiveAccess } from "@/features/objectives/access";
import type { CardSize } from "@/features/objectives/goal-map/layout";
import type { MapItem } from "@/features/objectives/goal-map/map-items";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { AddToMission, AddToObjective, KindIcon } from "@/features/objectives/goals/goal-menus";
import { goalHref, NodeStates, PicFaces } from "@/features/objectives/goals/goal-row-parts";
import { StatusBadge } from "@/shared/display/status-badge";
import { ProgressBar } from "@/shared/display/progress-bar";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const addClass = "size-7 pointer-coarse:size-11";

function useCountText() {
  return (item: MapItem) => {
    const count = item.children.length;
    if (item.kind === "vision") return plural(count, { one: "# mission", other: "# missions" });
    if (item.kind === "mission")
      return plural(count, { one: "# objective", other: "# objectives" });
    return plural(count, { one: "# KPI", other: "# KPIs" });
  };
}

function AddMission({ division }: { division: GoalTreeDivision }) {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  if (!access.canEditStatement(division)) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t`Add mission`}
      title={t`Add mission`}
      className={cn("text-muted-foreground", addClass)}
      onClick={actions.addMission}
    >
      <PlusIcon aria-hidden="true" />
    </Button>
  );
}

function CardAdd({
  item,
  division,
  year,
}: {
  item: MapItem;
  division: GoalTreeDivision;
  year: number;
}) {
  if (!item.node) return <AddMission division={division} />;
  if (item.node.kind === "mission")
    return (
      <AddToMission
        mission={item.node.mission}
        division={division}
        year={year}
        className={addClass}
      />
    );
  return item.node.kind === "objective" ? (
    <AddToObjective objective={item.node.objective} className={addClass} />
  ) : null;
}

function CardFoot({ item }: { item: MapItem }) {
  const countText = useCountText();
  const kpi = item.node?.kind === "kpi" ? item.node.kpi : null;
  const [only] = kpi?.pics ?? [];
  return (
    <span className="flex h-6 min-w-0 shrink-0 items-center gap-2 text-[0.8125rem] text-muted-foreground tabular-nums">
      {kpi ? (
        <>
          <PicFaces people={kpi.pics} />
          {kpi.pics.length === 1 && only ? (
            <bdi aria-hidden="true" className="min-w-0 truncate">
              {only.name}
            </bdi>
          ) : null}
        </>
      ) : item.children.length > 0 ? (
        countText(item)
      ) : null}
    </span>
  );
}

function useKindLabel() {
  const { t } = useLingui();
  return (item: MapItem) => {
    if (item.node?.kind === "mission") {
      const { number } = item.node.mission;
      return number === null ? t`Mission` : t`Mission ${number}`;
    }
    if (item.kind === "vision") return t`Vision`;
    return item.kind === "objective" ? t`Objective` : t`KPI`;
  };
}

export const GoalMapCard = memo(function GoalMapCard({
  item,
  division,
  year,
  x,
  y,
  size,
  open,
  selected,
  tabbable,
  fresh,
  hrefTemplate,
  onFlip,
}: {
  item: MapItem;
  division: GoalTreeDivision;
  year: number;
  x: number;
  y: number;
  size: CardSize;
  open: boolean;
  selected: boolean;
  tabbable: boolean;
  fresh: boolean;
  hrefTemplate: string;
  onFlip: (id: string) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const countText = useCountText();
  const label = useKindLabel()(item);
  const { node } = item;
  const name = item.name ?? t`No vision yet`;
  const counted = countText(item);
  const count = item.children.length;
  return (
    <div
      data-map-card={item.id}
      className={cn(
        "absolute",
        fresh &&
          "transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none",
      )}
      style={{ left: x - size.width / 2, top: y, width: size.width, height: size.height }}
    >
      <article
        aria-label={`${label}: ${name}`}
        className={cn(
          "relative flex h-full flex-col gap-1.5 rounded-lg border bg-card px-3 pt-2 pb-3 has-[[data-goal-title]:focus-visible]:outline-2 has-[[data-goal-title]:focus-visible]:outline-offset-2 has-[[data-goal-title]:focus-visible]:outline-ring",
          selected ? "border-mark ring-1 ring-mark" : "pointer-fine:hover:border-input",
        )}
      >
        <div className="flex h-7 shrink-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
          <KindIcon kind={item.kind} />
          <span className="shrink-0">{label}</span>
          <span className="ms-auto flex h-6 min-w-0 flex-wrap justify-end gap-1 overflow-hidden">
            {node ? <NodeStates node={node} /> : null}
          </span>
          <span className="relative z-1 -me-1.5 shrink-0 empty:hidden">
            <CardAdd item={item} division={division} year={year} />
          </span>
        </div>
        <a
          href={goalHref(hrefTemplate, item.ref)}
          draggable={false}
          tabIndex={tabbable ? 0 : -1}
          data-goal-title={item.ref}
          data-goal-open={item.ref}
          data-goal-row={item.ref}
          aria-current={selected || undefined}
          title={name}
          className={cn(
            "line-clamp-2 h-10 shrink-0 text-sm/5 font-medium outline-none [overflow-wrap:anywhere] after:absolute after:inset-0",
            item.name === null && "text-muted-foreground",
          )}
        >
          <bdi>{name}</bdi>
        </a>
        <div className="flex h-5 shrink-0 items-center overflow-hidden">
          {node?.kind === "kpi" && node.kpi.monitoring ? (
            <StatusBadge>{t`Monitoring only`}</StatusBadge>
          ) : (
            <ProgressBar
              value={item.achievement}
              label={t`Achievement of ${name}`}
              className="w-full *:last:min-w-0 *:last:shrink *:last:truncate"
            />
          )}
        </div>
        <CardFoot item={item} />
      </article>
      {count > 0 ? (
        <button
          type="button"
          tabIndex={tabbable ? 0 : -1}
          aria-expanded={open}
          aria-label={open ? t`Collapse ${name}, ${counted}` : t`Expand ${name}, ${counted}`}
          onClick={() => onFlip(item.id)}
          className="absolute bottom-0 left-1/2 z-2 grid h-6 min-w-8 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full border border-input bg-background px-2 text-xs font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-7 pointer-coarse:min-w-10 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-2 pointer-fine:hover:bg-muted"
        >
          {open ? <ChevronUpIcon aria-hidden="true" className="size-3.5" /> : format.number(count)}
        </button>
      ) : null}
    </div>
  );
});
