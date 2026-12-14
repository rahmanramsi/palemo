// Small display pieces shared by the projects list, cards and detail page.
import { useLingui } from "@lingui/react";
import { Plural, useLingui as useLinguiMacro } from "@lingui/react/macro";

import type { ProjectStatus } from "@/api/generated/model/projectStatus";
import { projectStatusLabels, projectStatusTone } from "@/features/projects/labels";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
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

/** "Dec 1, 2026 to Jan 15, 2027" (absolute dates, a word instead of a dash: W-13). */
export function DateRange({ start, finish }: { start: string; finish: string }) {
  const format = useFormat();
  return (
    // May wrap (balanced) rather than spill into the next column: "28 Nov sampai 20 Des 2026"
    // is wider than the 11rem Dates column in Indonesian (F-r4-009).
    <span className="font-numeric tabular-nums text-balance">
      {format.dateRange(start, finish)}
    </span>
  );
}

/** Division name from the shared lookup (one request for all rows). */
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
      // Wraps instead of truncating: the full name is never hover-only (UX §6.5).
      <span className="block wrap-anywhere" dir="auto">
        {name}
      </span>
    );
  // No lookup and not loading: it failed (the filters show the error with retry), so the name is
  // not known, not "unknown".
  const fallback = isPending ? t`Loading…` : lookup ? t`Unknown division` : "–";
  return <span className="text-muted-foreground">{fallback}</span>;
}

/**
 * "3 of 8 tasks done" (numbers tabular); "No tasks" when there are none. `compact` (table cell
 * under a "Tasks" header): "3 of 8", "–" when there are none, so the column stays narrow.
 * `labelled` (value of a "Tasks" fact): "3 of 8 done", the label isn't repeated (W-22, F-r4-032).
 */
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
    return (
      // One line: "12 dari / 30" read as two numbers (F-r4-009); the column is sized for it.
      <span className="font-numeric tabular-nums whitespace-nowrap">{t`${doneText} of ${totalText}`}</span>
    );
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
