import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { Suspense, useRef } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import type { AuditEvent } from "@/api/generated/model/auditEvent";
import { Forbidden } from "@/app/access-pages";
import {
  AuditActor,
  AuditEntity,
  auditEntityText,
  AuditTime,
} from "@/features/audit/components/audit-cells";
import { AuditFilters, auditClearKeys } from "@/features/audit/components/audit-filters";
import { actionLabel } from "@/features/audit/labels";
import { auditRoute, useAuditEvent, useAuditList } from "@/features/audit/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { cn } from "@/shared/lib/utils";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const AuditEventSheet = lazyWithRetry(
  () => import("@/features/audit/components/audit-event-sheet"),
);

const stretchedLink =
  "text-start font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid";

function EventLink({
  event,
  onOpen,
  className,
}: {
  event: AuditEvent;
  onOpen: (trigger: HTMLElement) => void;
  className?: string;
}) {
  const { i18n } = useLinguiRuntime();
  const label = actionLabel(i18n, event.action);
  return (
    <Link
      from="/admin/audit"
      to="."
      search={(prev) => ({ ...prev, event: event.id })}
      state={(prev) => ({ ...prev, palemoOverlay: "event" })}
      resetScroll={false}
      aria-haspopup="dialog"
      title={label}
      onClick={(e) => onOpen(e.currentTarget)}
      className={cn(stretchedLink, className)}
    >
      {label === event.action ? <code className="text-sm break-all">{label}</code> : label}
    </Link>
  );
}

export function AuditPage() {
  const { t } = useLingui();
  const list = useListSearch();
  const { search, query, issues, valid, allowed } = useAuditList();
  const events = query.data?.items;
  const overlay = useOverlayParam("event");
  const sheetOpen = overlay.isOpen;
  const sheetMounted = useMountAfterFirstOpen(sheetOpen);
  const openedFrom = useRef<HTMLElement | null>(null);
  const selected = useAuditEvent(overlay.value, events, query.isPending && valid, allowed);
  const { i18n } = useLinguiRuntime();
  const filteredActor = search.actor_id
    ? events?.find((e) => e.actor?.id === search.actor_id)?.actor
    : undefined;
  const filteredEntity = search.entity_id
    ? events?.find((e) => e.entity_id === search.entity_id)
    : undefined;

  if (!allowed) return <Forbidden embedded />;
  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = auditClearKeys.some((k) => Boolean(search[k]));
  const rememberTrigger = (trigger: HTMLElement) => {
    openedFrom.current = trigger;
  };

  return (
    <PageFrame title={t`Audit log`}>
      <AuditFilters
        appliedActor={filteredActor}
        entityLabel={filteredEntity ? auditEntityText(i18n, filteredEntity) : undefined}
      />
      {valid ? (
        <DataTable<AuditEvent>
          cardsBelow="container"
          narrow="rows"
          caption={t`Audit events, newest first`}
          errorTitle={t`Audit log couldn’t be loaded`}
          query={query}
          getRowKey={(e) => e.id}
          paginationLabel={t`Audit log pages`}
          rowClassName="relative h-12 cursor-pointer"
          columns={[
            {
              id: "time",
              header: t`Time`,
              width: "9rem",
              grow: 12,
              className: "whitespace-nowrap text-muted-foreground",
              skeletonWidth: "6rem",
              cell: (e) => (
                <span className="relative z-10">
                  <AuditTime event={e} />
                </span>
              ),
            },
            {
              id: "actor",
              header: t`Person`,
              width: "9rem",
              grow: 18,
              skeletonWidth: "7rem",
              cell: (e) => <AuditActor event={e} />,
            },
            {
              id: "action",
              rowHeader: true,
              header: t`Event`,
              width: "12rem",
              grow: 26,
              skeletonWidth: "7rem",
              cell: (e) => (
                <EventLink event={e} onOpen={rememberTrigger} className="line-clamp-2" />
              ),
            },
            {
              id: "entity",
              header: t`Entity`,
              skeletonWidth: "9rem",
              cell: (e) => <AuditEntity event={e} />,
            },
          ]}
          renderCard={(e) => (
            <div className="relative grid grid-cols-1 gap-0.5 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <EventLink event={e} onOpen={rememberTrigger} className="min-w-0 flex-1" />
                <AuditTime
                  event={e}
                  className="relative z-10 shrink-0 text-[0.8125rem] text-muted-foreground"
                />
              </div>
              <div className="min-w-0 text-[0.8125rem] text-muted-foreground">
                <AuditEntity event={e} />
              </div>
              <div className="min-w-0 text-[0.8125rem] text-muted-foreground">
                <AuditActor event={e} />
              </div>
            </div>
          )}
          cardSkeletonClassName="h-[5.75rem]"
          empty={
            hasFilters ? (
              <EmptyState
                kind="no-results"
                title={t`No events match these filters`}
                onClearFilters={() => list.clearFilters(auditClearKeys)}
              />
            ) : (
              <EmptyState kind="no-data" title={t`No events recorded yet`} />
            )
          }
        />
      ) : (
        <div
          role="status"
          className="flex max-w-3xl items-start gap-2 rounded-lg border bg-card px-4 py-6 text-sm"
        >
          <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="grid gap-1">
            {Object.entries(issues).map(([field, issue]) => (
              <p key={field}>{i18n._(issue)}</p>
            ))}
          </div>
        </div>
      )}

      {sheetMounted ? (
        <Suspense fallback={null}>
          <AuditEventSheet
            open={sheetOpen}
            onClose={overlay.close}
            finalFocus={openedFrom}
            event={selected.event}
            loading={selected.loading}
            error={selected.error}
            onRetry={selected.retry}
            entityFiltered={search.entity_id}
            onShowEntityEvents={(event) => {
              if (!event.entity_id) return;
              list.setFilters({
                entity_type: event.entity_type,
                entity_id: event.entity_id,
                user_id: undefined,
                event: undefined,
              });
            }}
          />
        </Suspense>
      ) : null}
    </PageFrame>
  );
}
