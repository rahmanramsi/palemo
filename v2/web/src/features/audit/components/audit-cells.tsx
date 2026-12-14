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
import { shortRecordId } from "@/shared/detail/detail-id";
import { CopyButton } from "@/shared/display/copy-button";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

// Foreground + underline: `text-primary` is 4.04:1 on the dark card (axe color-contrast, E2EB).
const linkClass = "font-medium underline underline-offset-4 hover:no-underline";

/**
 * Rows: relative time with the exact time on tap, hover or keyboard (W-12). `exact` (event sheet):
 * absolute time in the organization zone with seconds and the zone abbreviation (an audit time
 * must be unambiguous); `<time>` keeps the exact instant.
 */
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

/** Actor name: "System" for server actions, otherwise `AuditEvent.actor` (joined by the server). */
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
  // The user row can no longer be resolved (contract: actor = null).
  return <span className="text-muted-foreground">{t`Unknown user`}</span>;
}

/**
 * Readable action ("Task changed"). `showCode` (event sheet only, W-15): the recorded code
 * (`task.update`, a stable technical identifier, not translated) as secondary text. An unknown
 * code is shown once, as the code.
 */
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

/** "…6f5d1c2a" (the random tail, F-r6-018) with the full value in the title and a copy button. */
export function ShortId({ value, copyLabel }: { value: string; copyLabel: string }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      <code className="font-numeric text-xs tabular-nums" title={value}>
        {shortRecordId(value)}
      </code>
      <CopyButton value={value} label={copyLabel} className="pointer-coarse:size-11" />
    </span>
  );
}

/** Screen of an audited entity, when the app has one (deleted entities get no link). */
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

export function isDeleteAction(action: string): boolean {
  return action.endsWith(".delete");
}

/** Entity type label + short id (copyable), linked to the entity screen when there is one. */
export function AuditEntity({ event }: { event: AuditEvent }) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const label = entityTypeLabel(i18n, event.entity_type);
  // The name, when the recorded change carries it, so a new "Sales" division is findable by name.
  const name = entityNameOf(event);
  const text = name ? (
    <>
      {label}{" "}
      <span className="inline-block max-w-64 truncate align-bottom" title={name}>
        “{name}”
      </span>
    </>
  ) : (
    label
  );
  if (!event.entity_id) return <span>{text}</span>;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <EntityLink
        type={event.entity_type}
        id={event.entity_id}
        deleted={isDeleteAction(event.action)}
      >
        {text}
      </EntityLink>
      <ShortId value={event.entity_id} copyLabel={t`Copy entity ID`} />
    </span>
  );
}
