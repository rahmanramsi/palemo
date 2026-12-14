// "Linked to" on knowledge detail (`linked_targets`): the objectives, KPIs, projects and tasks this
// item is linked to, each a link to its page. Links are managed on those pages.
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeLinkedTarget } from "@/api/generated/model/knowledgeLinkedTarget";
import { DetailSection } from "@/shared/detail/detail-page";
import { HelpPopover } from "@/shared/display/help-popover";
import { KpiLink } from "@/shared/display/kpi-link";

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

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
        <KpiLink kpiId={target.id} className="font-medium">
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

export function KnowledgeLinkedTargets({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const typeLabel: Record<KnowledgeLinkedTarget["type"], string> = {
    objective: t`Objective`,
    kpi: t`KPI`,
    project: t`Project`,
    task: t`Task`,
  };
  const count = item.linked_targets.length;
  return (
    <DetailSection
      id="knowledge-linked-heading"
      title={t`Linked to`}
      card
      action={
        <HelpPopover label={t`Linked to`}>
          {t`Links are added on the objective, KPI, project or task page by people who can edit it. On a task: also its assignees.`}
        </HelpPopover>
      }
    >
      {count === 0 ? (
        <p className="text-sm text-muted-foreground">{t`Not linked`}</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {item.linked_targets.map((target) => (
            <li key={`${target.type}:${target.id}`} className="grid min-w-0 gap-0.5">
              <span className="text-xs text-muted-foreground">{typeLabel[target.type]}</span>
              <TargetLink target={target} />
            </li>
          ))}
        </ul>
      )}
      {item.linked_targets_truncated ? (
        <p className="text-xs text-muted-foreground">{t`First ${count} shown`}</p>
      ) : null}
    </DetailSection>
  );
}
