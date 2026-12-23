import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { BotIcon } from "lucide-react";

import type { ActivityEntry } from "@/api/generated/model/activityEntry";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { ChangeList, useChangeValues } from "@/features/audit/components/record-activity";
import { activitySentence } from "@/features/collaboration/activity-sentence";
import { RelativeTime } from "@/shared/display/relative-time";
import { taskStatusIcons } from "@/shared/display/task-status";
import { initialsOf } from "@/shared/lib/initials";
import { usePermissions } from "@/shared/lib/permissions";

function statusAfter(entry: ActivityEntry): TaskStatus | null {
  if (entry.action === "review.submit") return "review";
  if (entry.entity.type !== "task") return null;
  const after = entry.changes.find((c) => c.field === "status")?.after;
  return typeof after === "string" && after in taskStatusIcons ? (after as TaskStatus) : null;
}

function RowIcon({ entry }: { entry: ActivityEntry }) {
  const status = statusAfter(entry);
  const Icon = status ? taskStatusIcons[status] : entry.actor ? null : BotIcon;
  return (
    <span
      aria-hidden="true"
      className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[0.5625rem] font-semibold text-muted-foreground"
    >
      {Icon ? <Icon className="size-3.5" /> : initialsOf(entry.actor?.name ?? "")}
    </span>
  );
}

export function ActivityRow({
  entry,
  count,
  taskId,
  note,
}: {
  entry: ActivityEntry;
  count: number;
  taskId: string;
  note: string | null;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const viewAudit = usePermissions()?.view_audit === true;
  const valuesOf = useChangeValues();
  const sentence = activitySentence(i18n, entry, (change) => valuesOf(entry.entity.type, change));
  const child = entry.entity.id !== taskId ? entry.entity.name : null;
  return (
    <div className="flex min-w-0 items-start gap-2 py-1 text-[0.8125rem]/5" data-slot="task-event">
      <RowIcon entry={entry} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere] text-muted-foreground">
        <span className="font-medium text-foreground">{entry.actor?.name ?? t`System`}</span>{" "}
        {viewAudit ? (
          <Link
            to="/audit"
            search={{ event: entry.id }}
            className="underline-offset-4 hover:underline"
          >
            {sentence.text}
          </Link>
        ) : (
          sentence.text
        )}
        {child ? ` ${child}` : null}
        {count > 1 ? (
          <span className="ms-1.5 rounded bg-muted px-1 font-numeric tabular-nums">×{count}</span>
        ) : null}
        {sentence.complete ? null : <ChangeList entry={entry} recordId={taskId} />}
        {note ? (
          <p className="mt-0.5 whitespace-pre-line text-foreground" dir="auto">
            {note}
          </p>
        ) : null}
      </div>
      <RelativeTime timestamp={entry.at} className="shrink-0 text-xs/5 text-muted-foreground" />
    </div>
  );
}
