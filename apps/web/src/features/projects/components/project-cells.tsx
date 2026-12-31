import { useLingui } from "@lingui/react";
import { Plural, useLingui as useLinguiMacro } from "@lingui/react/macro";

import type { ProjectStatus } from "@/api/generated/model/projectStatus";
import type { Risk } from "@/api/generated/model/risk";
import { projectStatusLabels, projectStatusTone } from "@/features/projects/labels";
import { ProgressBar } from "@/shared/display/progress-bar";
import { StatusBadge } from "@/shared/display/status-badge";
import { completionPercent, useFormat } from "@/shared/lib/format";
import type { DivisionLookup } from "@/shared/lookups/divisions";

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const { i18n } = useLingui();
  const { tone, icon } = projectStatusTone[status];
  return (
    <StatusBadge tone={tone} icon={icon}>
      {i18n._(projectStatusLabels[status])}
    </StatusBadge>
  );
}

export function isProjectLate({ status, risk }: { status: ProjectStatus; risk: Risk }) {
  return status === "active" && risk === "late";
}

export function ProgressSummary({
  done,
  total,
  label,
}: {
  done: number;
  total: number;
  label: string;
}) {
  const { t } = useLinguiMacro();
  if (total === 0) return <span className="text-sm text-muted-foreground">{t`No tasks`}</span>;
  const progress = completionPercent(done, total);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ProgressBar className="min-w-10 flex-1" showValue={false} value={progress} label={label} />
      <span className="min-w-[7ch] shrink-0 whitespace-nowrap text-sm text-muted-foreground">
        <TaskCount compact done={done} total={total} />
      </span>
    </div>
  );
}

export function DateRange({ start, finish }: { start: string; finish: string }) {
  const format = useFormat();
  return (
    <span className="font-numeric tabular-nums text-balance">
      {format.dateRange(start, finish)}
    </span>
  );
}

export function DivisionName({
  lookup,
  divisionId,
  isPending,
}: {
  lookup: DivisionLookup | undefined;
  divisionId: string;
  isPending?: boolean;
}) {
  const { t } = useLinguiMacro();
  const name = lookup?.byId.get(divisionId)?.name;
  if (name)
    return (
      <span className="block wrap-anywhere" dir="auto">
        {name}
      </span>
    );
  const fallback = isPending ? t`Loading…` : lookup ? t`Unknown division` : "–";
  return <span className="text-muted-foreground">{fallback}</span>;
}

export function TaskCount({
  done,
  total,
  compact = false,
  labelled = false,
}: {
  done: number;
  total: number;
  compact?: boolean;
  labelled?: boolean;
}) {
  const { t } = useLinguiMacro();
  const format = useFormat();
  if (total === 0)
    return compact ? (
      <span className="text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{t`No tasks`}</span>
      </span>
    ) : (
      <span className="text-muted-foreground">{t`No tasks`}</span>
    );
  const doneText = format.number(done);
  if (compact) {
    const totalText = format.number(total);
    return <span className="font-numeric tabular-nums">{t`${doneText} of ${totalText}`}</span>;
  }
  if (labelled) {
    const totalText = format.number(total);
    return <span className="font-numeric tabular-nums">{t`${doneText} of ${totalText} done`}</span>;
  }
  return (
    <span className="font-numeric tabular-nums">
      <Plural
        value={total}
        one={`${doneText} of # task done`}
        other={`${doneText} of # tasks done`}
      />
    </span>
  );
}
