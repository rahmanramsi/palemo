import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeLinkedTarget } from "@/api/generated/model/knowledgeLinkedTarget";
import { Button } from "@/components/ui/button";
import { KpiLink } from "@/shared/display/kpi-link";

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground";

function TargetLink({ target }: { target: KnowledgeLinkedTarget }) {
  switch (target.type) {
    case "objective":
      return (
        <Link
          to="/objectives/$objectiveId"
          params={{ objectiveId: target.id }}
          className={linkClass}
        >
          {target.name}
        </Link>
      );
    case "kpi":
      return (
        <KpiLink kpiId={target.id} className={linkClass}>
          {target.name}
        </KpiLink>
      );
    case "project":
      return (
        <Link to="/projects/$projectId" params={{ projectId: target.id }} className={linkClass}>
          {target.name}
        </Link>
      );
    case "task":
      return (
        <Link to="/tasks/$taskId" params={{ taskId: target.id }} className={linkClass}>
          {target.name}
        </Link>
      );
    default:
      return <span>{target.name}</span>;
  }
}

const CHIPS_SHOWN = 6;

const chipClass =
  "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm pointer-coarse:min-h-11";

export function UsedInChips({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const labelId = useId();
  const [expanded, setExpanded] = useState(false);
  const typeLabel: Record<KnowledgeLinkedTarget["type"], string> = {
    objective: t`Objective`,
    kpi: t`KPI`,
    project: t`Project`,
    task: t`Task`,
  };
  const targets = item.linked_targets;
  if (targets.length === 0) return null;
  const shown = expanded ? targets : targets.slice(0, CHIPS_SHOWN);
  const hidden = targets.length - shown.length;
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5"
      data-slot="knowledge-used-in"
    >
      <span id={labelId} className="text-sm text-muted-foreground">
        {t`Used in`}
      </span>
      <ul className="contents">
        {shown.map((target) => (
          <li key={`${target.type}:${target.id}`} className={chipClass}>
            <span className="shrink-0 text-xs text-muted-foreground">{typeLabel[target.type]}</span>
            <span className="min-w-0 truncate">
              <TargetLink target={target} />
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 || expanded ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0 pointer-coarse:min-h-11"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t`Show less` : t`Show more`}
        </Button>
      ) : null}
    </div>
  );
}
