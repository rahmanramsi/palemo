import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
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
import { AuditUserFilter } from "@/features/audit/components/audit-user-filter";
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

const stretchedButton =
  "text-start font-medium underline-offset-4 outline-none hover:underline focus-visible:underline after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid";

function OpenEventButton({
  event,
  onOpen,
  className,
}: {
  event: AuditEvent;
  onOpen: (id: string, trigger: HTMLElement) => void;
  className?: string;
}) {
  const { i18n } = useLinguiRuntime();
  const label = actionLabel(i18n, event.action);
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => onOpen(event.id, e.currentTarget)}
      className={className ? `${stretchedButton} ${className}` : stretchedButton}
    >
      {label === event.action ? <code className="text-sm break-all">{label}</code> : label}
    </button>
  );
}

export function AuditPage() {
  const { t } = useLingui();
  const list = useListSearch();
  const { search, query, valid, allowed } = useAuditList();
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
  const open = (id: string, trigger: HTMLElement) => {
    openedFrom.current = trigger;
    overlay.open(id);
  };

  return (
    <>
      <PageHeader title={title} />

      <div className="grid gap-4">
        {search.user_id ? <AuditUserFilter userId={search.user_id} /> : null}
        <AuditFilters
          appliedActor={filteredActor}
          entityLabel={filteredEntity ? auditEntityText(i18n, filteredEntity) : undefined}
        />
        {valid ? (
          <DataTable<AuditEvent>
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
                rowHeader: true,
                className: "whitespace-nowrap",
                skeletonWidth: "6rem",
                cell: (e) => (
                  <span className="relative z-10">
                    <AuditTime event={e} />
                  </span>
                ),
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
                cell: (e) => <OpenEventButton event={e} onOpen={open} />,
              },
              {
                id: "entity",
                header: t`Entity`,
                skeletonWidth: "9rem",
                cell: (e) => <AuditEntity event={e} />,
              },
            ]}
            renderCard={(e) => (
              <div className="relative grid gap-1.5 rounded-xl border bg-card p-3 text-sm">
                <div className="grid min-w-0 gap-0.5">
                  <OpenEventButton event={e} onOpen={open} className="after:rounded-xl" />
                  <AuditTime
                    event={e}
                    className="relative z-10 w-fit text-xs text-muted-foreground"
                  />
                </div>
                <AuditActor event={e} />
                <div className="min-w-0 text-muted-foreground">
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
    </>
  );
}
