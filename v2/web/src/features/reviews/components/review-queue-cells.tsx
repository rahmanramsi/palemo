import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  FolderKanbanIcon,
  GaugeIcon,
  HourglassIcon,
  InboxIcon,
  MoreHorizontalIcon,
  SquareCheckBigIcon,
} from "lucide-react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ReviewStatusBadge } from "@/features/reviews/components/review-meta";
import { formatWaiting, isLongWait, waitingSecondsOf } from "@/features/reviews/format";
import { scopeIcons, scopeLabels } from "@/features/reviews/labels";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ReviewTaskLink({
  item,
  stretched = false,
}: {
  item: ReviewQueueItem;
  stretched?: boolean;
}) {
  return (
    <Link
      to="/reviews/$reviewId"
      params={{ reviewId: item.id }}
      dir="auto"
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched &&
          "leading-6 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid",
      )}
      title={item.task.title}
    >
      {item.task.title}
    </Link>
  );
}

export function ReviewParent({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const context = item.task.context;
  const icon = "mt-0.5 size-4 shrink-0 text-muted-foreground";
  const [Icon, kind, name] =
    context.type === "kpi" && context.kpi_id
      ? [GaugeIcon, t`KPI`, context.kpi_name ?? t`KPI`]
      : context.type === "project" && context.project_id
        ? [FolderKanbanIcon, t`Project`, context.project_name ?? t`Project`]
        : [InboxIcon, null, t`Standalone task`];
  return (
    <p className="flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground">
      <Icon aria-hidden="true" className={icon} />
      {kind ? <span className="sr-only">{kind}</span> : null}
      <span dir="auto" className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={name}>
        {name}
      </span>
    </p>
  );
}

export function ResubmissionNo({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const no = item.submission_no;
  if (no < 2) return null;
  return (
    <span className="shrink-0 font-numeric text-sm text-muted-foreground tabular-nums">
      {t`Submission #${no}`}
    </span>
  );
}

export function ReviewRowMenu({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const title = item.task.title;
  const context = item.task.context;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${title}`}
            className="relative z-10 pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem render={<Link to="/tasks/$taskId" params={{ taskId: item.task_id }} />}>
          <SquareCheckBigIcon aria-hidden="true" />
          {t`Go to task`}
        </DropdownMenuItem>
        {context.type === "project" && context.project_id ? (
          <DropdownMenuItem
            render={<Link to="/projects/$projectId" params={{ projectId: context.project_id }} />}
          >
            <FolderKanbanIcon aria-hidden="true" />
            {t`Go to project`}
          </DropdownMenuItem>
        ) : null}
        {context.type === "kpi" && context.kpi_id ? (
          <DropdownMenuItem render={<Link to="/kpis/$kpiId" params={{ kpiId: context.kpi_id }} />}>
            <GaugeIcon aria-hidden="true" />
            {t`Go to KPI`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ScopeBadge({ item }: { item: ReviewQueueItem }) {
  const { i18n } = useLinguiRuntime();
  const scope = item.reviewer_scope;
  return (
    <StatusBadge tone="neutral" icon={scopeIcons[scope]}>
      {i18n._(scopeLabels[scope])}
    </StatusBadge>
  );
}

export function WaitingTime({
  item,
  labelled = false,
}: {
  item: ReviewQueueItem;
  labelled?: boolean;
}) {
  const { t } = useLingui();
  const { locale } = useFormat();
  const seconds = waitingSecondsOf(item);
  const long = item.status === "pending" && isLongWait(seconds);
  const duration = formatWaiting(locale, seconds);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-numeric tabular-nums",
        long ? "font-medium text-foreground" : null,
      )}
    >
      {long ? <HourglassIcon aria-hidden="true" className="size-3.5" /> : null}
      {labelled ? t`Waiting ${duration}` : duration}
      {long ? <span className="sr-only">{t`(2 days or longer)`}</span> : null}
    </span>
  );
}

export function AssigneeName({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  return (
    <span className="block truncate" title={item.task.assignee?.name}>
      {item.task.assignee?.name ?? t`No PIC`}
    </span>
  );
}

export function ReviewQueueCard({
  item,
  showScope,
}: {
  item: ReviewQueueItem;
  showScope: boolean;
}) {
  const { t } = useLingui();
  const assignee = item.task.assignee?.name ?? t`No PIC`;
  const pending = item.status === "pending";
  return (
    <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 flex-1 gap-1">
          <ReviewTaskLink item={item} stretched />
          <ReviewParent item={item} />
        </div>
        <ReviewRowMenu item={item} />
      </div>
      <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="min-w-0 truncate">{assignee}</span>
        <span className="flex flex-wrap items-center gap-3">
          <ResubmissionNo item={item} />
          <WaitingTime item={item} labelled />
        </span>
      </p>
      {pending ? (
        showScope ? (
          <div>
            <ScopeBadge item={item} />
          </div>
        ) : null
      ) : (
        <div>
          <ReviewStatusBadge status={item.status} />
        </div>
      )}
    </div>
  );
}
