import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { CircleAlertIcon, ListFilterIcon, PanelRightOpenIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import type { AuditEvent } from "@/api/generated/model/auditEvent";
import { Forbidden } from "@/app/access-pages";
import { Button } from "@/components/ui/button";
import {
  AuditAction,
  AuditActor,
  AuditEntity,
  AuditTime,
} from "@/features/audit/components/audit-cells";
import { AuditFilters, auditFilterKeys } from "@/features/audit/components/audit-filters";
import { actionLabel } from "@/features/audit/labels";
import { auditRoute, useAuditEvent, useAuditList } from "@/features/audit/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const AuditEventSheet = lazyWithRetry(
  () => import("@/features/audit/components/audit-event-sheet"),
);

const title = msg`Audit log`;

function DetailsButton({ event, onOpen }: { event: AuditEvent; onOpen: (id: string) => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const action = actionLabel(i18n, event.action);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t`Show changes: ${action}`}
      title={t`Show changes`}
      onClick={() => onOpen(event.id)}
    >
      <PanelRightOpenIcon aria-hidden="true" />
    </Button>
  );
}

/** Row action: filter the log to this event's entity (was inside the sheet, IA-2, F-r3-011). */
function EntityEventsButton({ event }: { event: AuditEvent }) {
  const { t } = useLingui();
  const list = useListSearch();
  const search = auditRoute.useSearch();
  const entityId = event.entity_id;
  if (!entityId || search.entity_id === entityId) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t`All events of this entity`}
      title={t`All events of this entity`}
      onClick={() => list.setFilters({ entity_type: event.entity_type, entity_id: entityId })}
    >
      <ListFilterIcon aria-hidden="true" />
    </Button>
  );
}

function RowActions({ event, onOpen }: { event: AuditEvent; onOpen: (id: string) => void }) {
  return (
    <span className="inline-flex items-center justify-end gap-1">
      <EntityEventsButton event={event} />
      <DetailsButton event={event} onOpen={onOpen} />
    </span>
  );
}

/** Audit log (journey J-A3, admin only): who changed what and when. */
export function AuditPage() {
  const { t } = useLingui();
  const list = useListSearch();
  const { search, query, valid, allowed } = useAuditList();
  const events = query.data?.items;
  const overlay = useOverlayParam("event");
  const sheetOpen = overlay.isOpen;
  const sheetMounted = useMountAfterFirstOpen(sheetOpen);
  const selected = useAuditEvent(overlay.value, events, query.isPending && valid, allowed);
  // Name for the "By" filter: every row of a filtered page has that actor.
  const filteredActor = search.actor_id
    ? events?.find((e) => e.actor?.id === search.actor_id)?.actor
    : undefined;

  // The server decides access (admin only): a 403 shows the forbidden state. `/me.permissions
  // .view_audit` = false shows it without a request (display hint only).
  if (!allowed) return <Forbidden embedded />;
  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = auditFilterKeys.some((k) => Boolean(search[k]));
  const open = (id: string) => overlay.open(id);

  return (
    <>
      <PageHeader title={title} />

      <div className="grid gap-4">
        <AuditFilters appliedActor={filteredActor} />
        {valid ? (
          <DataTable<AuditEvent>
            caption={t`Audit events, newest first`}
            errorTitle={t`Audit log couldn’t be loaded`}
            query={query}
            getRowKey={(e) => e.id}
            paginationLabel={t`Audit log pages`}
            columns={[
              {
                id: "time",
                header: t`Time`,
                width: "9rem",
                rowHeader: true,
                className: "whitespace-nowrap",
                skeletonWidth: "6rem",
                cell: (e) => <AuditTime event={e} />,
              },
              {
                id: "actor",
                header: t`By`,
                width: "9rem",
                skeletonWidth: "7rem",
                cell: (e) => <AuditActor event={e} />,
              },
              {
                id: "action",
                header: t`Event`,
                width: "12rem",
                skeletonWidth: "7rem",
                cell: (e) => <AuditAction event={e} />,
              },
              {
                // No width: the entity takes the space left, so the table fits at 1280 (IA-26).
                id: "entity",
                header: t`Entity`,
                skeletonWidth: "9rem",
                cell: (e) => <AuditEntity event={e} />,
              },
              {
                // The request ID is in the details sheet (with copy), not a column of its own.
                id: "details",
                header: t`Details`,
                width: "6rem",
                headerHidden: true,
                align: "end",
                skeletonWidth: "2rem",
                cell: (e) => <RowActions event={e} onOpen={open} />,
              },
            ]}
            renderCard={(e) => (
              <div className="grid gap-1.5 rounded-xl border bg-card p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="grid min-w-0 gap-0.5">
                    <AuditAction event={e} />
                    <AuditTime event={e} className="text-xs text-muted-foreground" />
                  </div>
                  <RowActions event={e} onOpen={open} />
                </div>
                <AuditActor event={e} />
                <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                  <AuditEntity event={e} />
                </div>
              </div>
            )}
            cardSkeletonClassName="h-[7.5rem]"
            empty={
              hasFilters ? (
                <EmptyState
                  kind="no-results"
                  title={t`No events match these filters`}
                  onClearFilters={() => list.clearFilters(auditFilterKeys)}
                />
              ) : (
                <EmptyState kind="no-data" title={t`No events recorded yet`} />
              )
            }
          />
        ) : (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-dashed border-input px-4 py-6 text-sm"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <p>{t`These filters can’t be combined. Fix the highlighted fields and apply them again.`}</p>
          </div>
        )}
      </div>

      {sheetMounted ? (
        <Suspense fallback={null}>
          <AuditEventSheet
            open={sheetOpen}
            onClose={overlay.close}
            event={selected.event}
            loading={selected.loading}
            error={selected.error}
            onRetry={selected.retry}
          />
        </Suspense>
      ) : null}
    </>
  );
}
