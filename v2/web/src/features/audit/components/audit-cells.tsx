import type { I18n } from "@lingui/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { BotIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { AuditEvent } from "@/api/generated/model/auditEvent";
import {
  actionLabel,
  entityNameOf,
  entityTypeLabel,
  normalizeEntityType,
} from "@/features/audit/labels";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const linkClass = "font-medium underline underline-offset-4 hover:no-underline";

export function AuditTime({
  event,
  className,
  exact = false,
}: {
  event: AuditEvent;
  className?: string;
  exact?: boolean;
}) {
  const format = useFormat();
  if (!exact)
    return <RelativeTime timestamp={event.created_at} {...(className ? { className } : {})} />;
  return (
    <time dateTime={event.created_at} className={cn("font-numeric tabular-nums", className)}>
      {format.dateTime(event.created_at, { seconds: true, zoneName: true })}
    </time>
  );
}

export function AuditActor({ event }: { event: AuditEvent }) {
  const { t } = useLingui();
  if (event.actor_type === "system") {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <BotIcon aria-hidden="true" className="size-4" />
        {t`System`}
      </span>
    );
  }
  if (event.actor)
    return (
      <span className="block truncate" title={event.actor.name}>
        {event.actor.name}
      </span>
    );
  return <span className="text-muted-foreground">{t`Unknown user`}</span>;
}

export function AuditAction({
  event,
  showCode = false,
}: {
  event: AuditEvent;
  showCode?: boolean;
}) {
  const { i18n } = useLinguiRuntime();
  const label = actionLabel(i18n, event.action);
  if (label === event.action) return <code className="text-sm break-all">{event.action}</code>;
  if (!showCode) return <span className="font-medium">{label}</span>;
  return (
    <span className="grid">
      <span className="font-medium">{label}</span>
      <code className="text-xs break-all text-muted-foreground">{event.action}</code>
    </span>
  );
}

export function EntityLink({
  type,
  id,
  deleted,
  children,
}: {
  type: string;
  id: string;
  deleted: boolean;
  children: ReactNode;
}) {
  if (deleted) return <>{children}</>;
  switch (normalizeEntityType(type)) {
    case "task":
      return (
        <Link to="/tasks/$taskId" params={{ taskId: id }} className={linkClass}>
          {children}
        </Link>
      );
    case "project":
      return (
        <Link to="/projects/$projectId" params={{ projectId: id }} className={linkClass}>
          {children}
        </Link>
      );
    case "objective":
      return (
        <Link to="/objectives/$objectiveId" params={{ objectiveId: id }} className={linkClass}>
          {children}
        </Link>
      );
    case "kpi":
      return (
        <Link to="/kpis/$kpiId" params={{ kpiId: id }} className={linkClass}>
          {children}
        </Link>
      );
    case "knowledge_item":
      return (
        <Link to="/knowledge/$id" params={{ id }} className={linkClass}>
          {children}
        </Link>
      );
    case "division":
      return (
        <Link to="/org/divisions/$divisionId" params={{ divisionId: id }} className={linkClass}>
          {children}
        </Link>
      );
    case "review":
      return (
        <Link to="/reviews/$reviewId" params={{ reviewId: id }} className={linkClass}>
          {children}
        </Link>
      );
    default:
      return <>{children}</>;
  }
}

export function auditLinkTarget(
  event: Pick<AuditEvent, "entity_type" | "entity_id" | "before" | "after">,
): { type: string; id: string } | null {
  if (!event.entity_id) return null;
  if (normalizeEntityType(event.entity_type) === "review") {
    const taskId = event.after?.["task_id"] ?? event.before?.["task_id"];
    if (typeof taskId === "string") return { type: "task", id: taskId };
  }
  return { type: event.entity_type, id: event.entity_id };
}

export function isDeleteAction(action: string): boolean {
  return action.endsWith(".delete");
}

export function auditEntityText(i18n: I18n, event: AuditEvent): string {
  const label = entityTypeLabel(i18n, event.entity_type);
  const name = entityNameOf(event);
  return name ? `${label} “${name}”` : label;
}

export function AuditEntity({ event }: { event: AuditEvent }) {
  const { i18n } = useLinguiRuntime();
  const label = entityTypeLabel(i18n, event.entity_type);
  const name = entityNameOf(event);
  if (!name) return <span>{label}</span>;
  return (
    <span className="inline-flex min-w-0 max-w-full gap-1">
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 truncate" title={name}>
        “{name}”
      </span>
    </span>
  );
}

export function AuditEntityLink({ event }: { event: AuditEvent }) {
  const { i18n } = useLinguiRuntime();
  const text = auditEntityText(i18n, event);
  const target = auditLinkTarget(event);
  if (!target) return <span>{text}</span>;
  return (
    <EntityLink type={target.type} id={target.id} deleted={isDeleteAction(event.action)}>
      <span className="[overflow-wrap:anywhere]">{text}</span>
    </EntityLink>
  );
}
