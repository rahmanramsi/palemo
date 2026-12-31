import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { FolderKanbanIcon, GaugeIcon, MoreHorizontalIcon } from "lucide-react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BoardPriority } from "@/features/tasks/board/board-priority";
import { ReviewStatusBadge } from "@/features/reviews/components/review-meta";
import { isLongWait, waitingDays } from "@/features/reviews/format";
import { scopeIcons, scopeLabels } from "@/features/reviews/labels";
import { rememberOpenedReview } from "@/features/reviews/queue-return";
import { OverdueMark } from "@/shared/display/due-date";
import { PersonTime } from "@/shared/display/person-time";
import { PicCell } from "@/shared/display/pic-avatars";
import { useNow } from "@/shared/display/relative-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { TaskNumber } from "@/shared/display/task-number";
import { useFormat } from "@/shared/lib/format";
import { formatDuration } from "@/shared/lib/relative-age";
import { cn } from "@/shared/lib/utils";

export function ReviewTaskLink({ item, card = false }: { item: ReviewQueueItem; card?: boolean }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: item.task_id }}
      dir="auto"
      data-review-link={item.id}
      onClick={() => rememberOpenedReview(item.id)}
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline focus-visible:after:outline-2 focus-visible:after:outline-ring focus-visible:after:outline-solid",
        card
          ? "leading-6 after:rounded-xl focus-visible:after:outline-offset-2"
          : "focus-visible:after:-outline-offset-2",
      )}
      title={item.task.title}
    >
      {item.task.title}
    </Link>
  );
}

export function ReviewTaskFacts({ item }: { item: ReviewQueueItem }) {
  const { key, priority, due_date } = item.task;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2.5">
      <TaskNumber value={key} className="shrink-0" />
      <BoardPriority priority={priority} />
      {item.status === "pending" ? <OverdueMark dueDate={due_date} className="text-xs" /> : null}
    </span>
  );
}

export function ReviewParent({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const context = item.task.context;
  const icon = "mt-0.5 size-4 shrink-0 text-muted-foreground";
  const parent =
    context.type === "kpi" && context.kpi_id
      ? { Icon: GaugeIcon, kind: t`KPI`, name: context.kpi_name ?? t`KPI` }
      : context.type === "project" && context.project_id
        ? {
            Icon: FolderKanbanIcon,
            kind: t`Project`,
            name: context.project_name ?? t`Project`,
          }
        : null;
  if (!parent) return null;
  const { Icon, kind, name } = parent;
  return (
    <p className="flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground">
      <Icon aria-hidden="true" className={icon} />
      <span className="sr-only">{kind}</span>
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
  const hasParent =
    (context.type === "project" && context.project_id) ||
    (context.type === "kpi" && context.kpi_id);
  if (!hasParent) return null;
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

const DAY_MS = 86_400_000;

export function WaitingTime({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const { locale, timeZone, time } = useFormat();
  const days = waitingDays(item.submitted_at, useNow(), timeZone);
  const long = isLongWait(days);
  return (
    <span className="inline-flex items-center gap-1.5 font-numeric whitespace-nowrap tabular-nums">
      {item.unread ? (
        <span data-slot="unread-dot" className="size-2 shrink-0 rounded-full bg-mark">
          <span className="sr-only">{t`Unread`}</span>
        </span>
      ) : null}
      <time
        dateTime={item.submitted_at}
        className={long ? "font-medium text-foreground" : undefined}
      >
        {days === 0 ? time(item.submitted_at) : formatDuration(locale, days * DAY_MS)}
      </time>
      {long ? <span className="sr-only">{t`(2 days or longer)`}</span> : null}
    </span>
  );
}

export function DecidedTime({ item }: { item: ReviewQueueItem }) {
  return <PersonTime at={item.decided_at} className="text-sm text-muted-foreground" />;
}

export function ReviewPic({ item, className }: { item: ReviewQueueItem; className?: string }) {
  const people = item.task.assignees;
  return (
    <PicCell people={people} className={cn(people.length > 1 && "relative z-10", className)} />
  );
}

export function ReviewQueueCard({
  item,
  showScope,
}: {
  item: ReviewQueueItem;
  showScope: boolean;
}) {
  const pending = item.status === "pending";
  return (
    <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 flex-1 gap-1">
          <ReviewTaskLink item={item} card />
          <ReviewTaskFacts item={item} />
          <ReviewParent item={item} />
        </div>
        <div className="-me-2 -mt-2 -mb-2 empty:hidden">
          <ReviewRowMenu item={item} />
        </div>
      </div>
      <p className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <ReviewPic item={item} className="min-w-0 shrink" />
        <span className="flex shrink-0 items-center gap-3">
          <ResubmissionNo item={item} />
          {pending ? <WaitingTime item={item} /> : <DecidedTime item={item} />}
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
