import { Link, type LinkOptions } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

import { useGoalPanel } from "@/features/objectives/goals/goal-panel-context";
import { goalRefText, type GoalRef } from "@/features/objectives/goals/goal-ref";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

type OpenableRef = Extract<GoalRef, { kind: "kpi" | "objective" }>;

export const goalLinkClass =
  "relative rounded-sm [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3";

export function goalPageOf(ref: OpenableRef): LinkOptions {
  return ref.kind === "kpi"
    ? { to: "/kpis/$kpiId", params: { kpiId: ref.id } }
    : { to: "/objectives/$objectiveId", params: { objectiveId: ref.id } };
}

export function GoalLink({
  target,
  className,
  title,
  children,
}: {
  target: OpenableRef | Extract<GoalRef, { kind: "mission" }>;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  const panel = useGoalPanel();
  const shared = { className: cn(goalLinkClass, className), ...(title ? { title } : {}) };
  if (!panel && target.kind !== "mission")
    return (
      <Link {...goalPageOf(target)} {...shared}>
        {children}
      </Link>
    );
  if (!panel) return <span {...shared}>{children}</span>;
  const show = goalRefText(target);
  return (
    <Link
      to="."
      search={((prev: Record<string, unknown>) => ({ ...prev, show })) as never}
      resetScroll={false}
      onClick={(event: MouseEvent) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        panel.open(target);
      }}
      {...shared}
    >
      {children}
    </Link>
  );
}
