import type { ReactNode } from "react";

import { useLingui } from "@lingui/react/macro";
import { Link, linkOptions, useRouter } from "@tanstack/react-router";

import { ActiveDivisionLink } from "@/app/active-division";
import type { NotificationGroup } from "@/api/generated/model/notificationGroup";

export type RowTarget =
  | { kind: "task"; taskId: string; commentId: string | null }
  | { kind: "kpi"; kpiId: string }
  | { kind: "overdue"; divisionId: string }
  | { kind: "reviews" }
  | { kind: "overview" };

export function rowTarget(group: NotificationGroup): RowTarget | null {
  const latest = group.latest;
  if (group.subject_type === "task") {
    return group.task
      ? { kind: "task", taskId: group.task.id, commentId: latest.comment_id }
      : null;
  }
  if (group.subject_type === "kpi") return group.kpi ? { kind: "kpi", kpiId: group.kpi.id } : null;
  const digest = latest.digest;
  if (group.subject_type === "division") {
    if (!group.division) return null;
    if (digest && digest.overdue_tasks === 0 && digest.pending_reviews > 0)
      return { kind: "reviews" };
    return { kind: "overdue", divisionId: group.division.id };
  }
  if (!digest) return null;
  return digest.overdue_tasks === 0 && digest.pending_reviews > 0
    ? { kind: "reviews" }
    : { kind: "overview" };
}

export function RowLink({
  target,
  className,
  onClick,
  children,
}: {
  target: RowTarget;
  className: string;
  onClick: () => void;
  children: ReactNode;
}) {
  switch (target.kind) {
    case "task":
      return (
        <Link
          to="/tasks/$taskId"
          params={{ taskId: target.taskId }}
          search={target.commentId ? { comment: target.commentId } : {}}
          onClick={onClick}
          className={className}
        >
          {children}
        </Link>
      );
    case "kpi":
      return (
        <Link
          to="/kpis/$kpiId"
          params={{ kpiId: target.kpiId }}
          onClick={onClick}
          className={className}
        >
          {children}
        </Link>
      );
    case "overdue":
      return (
        <ActiveDivisionLink
          divisionId={target.divisionId}
          to="/overview/overdue-tasks"
          onClick={onClick}
          className={className}
        >
          {children}
        </ActiveDivisionLink>
      );
    case "reviews":
      return (
        <Link to="/reviews" onClick={onClick} className={className}>
          {children}
        </Link>
      );
    case "overview":
      return (
        <Link to="/overview" onClick={onClick} className={className}>
          {children}
        </Link>
      );
  }
}

export function useSubjectTitle(group: NotificationGroup): string | null {
  const { t } = useLingui();
  switch (group.subject_type) {
    case "task":
      return group.task?.title ?? null;
    case "kpi":
      return group.kpi?.name ?? null;
    case "division":
      return group.division?.name ?? null;
    case "organization":
      return group.latest.digest ? t`All divisions` : null;
  }
}

export function useUnavailableSubject(group: NotificationGroup): string {
  const { t } = useLingui();
  if (group.subject_type === "task") return t`Task unavailable`;
  if (group.subject_type === "kpi") return t`KPI unavailable`;
  return t`Digest unavailable`;
}

function subjectLinkOptions(target: RowTarget) {
  switch (target.kind) {
    case "task":
      return linkOptions({
        to: "/tasks/$taskId",
        params: { taskId: target.taskId },
        search: target.commentId ? { comment: target.commentId } : {},
      });
    case "kpi":
      return linkOptions({ to: "/kpis/$kpiId", params: { kpiId: target.kpiId } });
    case "overdue":
      return linkOptions({ to: "/overview/overdue-tasks" });
    case "reviews":
      return linkOptions({ to: "/reviews" });
    case "overview":
      return linkOptions({ to: "/overview" });
  }
}

export function useSubjectNavigation(target: RowTarget | null) {
  const router = useRouter();
  if (!target) return null;
  const options = subjectLinkOptions(target);
  return {
    href: router.buildLocation(options).href,
    navigate: () => void router.navigate(options),
    preload: () => void router.preloadRoute(options).catch(() => undefined),
  };
}
