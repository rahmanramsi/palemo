// Lazy chunk: audit event detail in a right-hand sheet (`?event=<id>`, Back closes it). Compact
// detail (DetailSummary: no page header inside a sheet, D-1): action, facts, then the changes.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { isNotFoundError } from "@/api/client";
import type { AuditEvent } from "@/api/generated/model/auditEvent";
import { AuditAction, AuditActor, AuditTime } from "@/features/audit/components/audit-cells";
import { AuditDiff } from "@/features/audit/components/audit-diff";
import { entityTypeLabel } from "@/features/audit/labels";
import { ErrorState } from "@/shared/async/error-state";
import { DetailSummary } from "@/shared/detail/detail-summary";
import { CopyButton } from "@/shared/display/copy-button";
import { OverlayBody } from "@/shared/overlays/overlay-layout";
import { SideSheet } from "@/shared/overlays/side-sheet";

function CopyValue({ value, copyLabel }: { value: string; copyLabel: string }) {
  return (
    <span className="flex items-start gap-1">
      <code className="font-numeric text-sm break-all tabular-nums select-all">{value}</code>
      <CopyButton value={value} label={copyLabel} />
    </span>
  );
}

export default function AuditEventSheet({
  open,
  onClose,
  event,
  loading,
  error,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  /** The event (from the current page or GET /audit/{event_id}). */
  event: AuditEvent | undefined;
  /** The list or the single event is still loading (don't say "not found" yet). */
  loading: boolean;
  /** Error of GET /audit/{event_id} (404 = unknown id or another organization). */
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={t`Audit event`}
      description={event ? <AuditTime event={event} exact /> : undefined}
      className="data-[side=right]:sm:max-w-xl"
    >
      <OverlayBody aria-live="polite">
        {event ? (
          <>
            <DetailSummary
              // The readable action only: recorded codes are not shown to people (F-r3-011).
              status={<AuditAction event={event} />}
              facts={[
                { label: t`By`, value: <AuditActor event={event} /> },
                // Plain text: the sheet holds no links to other pages (IA-2); the entity link is
                // in the list row.
                { label: t`Entity type`, value: entityTypeLabel(i18n, event.entity_type) },
                ...(event.entity_id
                  ? [
                      {
                        label: t`Entity ID`,
                        value: <CopyValue value={event.entity_id} copyLabel={t`Copy entity ID`} />,
                      },
                    ]
                  : []),
                ...(event.request_id
                  ? [
                      {
                        label: t`Request ID`,
                        value: (
                          <CopyValue value={event.request_id} copyLabel={t`Copy request ID`} />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            <section aria-labelledby="audit-changes-heading" className="grid gap-3">
              <h2 id="audit-changes-heading" className="font-heading text-base font-semibold">
                {t`Changes`}
              </h2>
              <AuditDiff event={event} />
            </section>
          </>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">{t`Loading…`}</p>
        ) : isNotFoundError(error) ? (
          <p className="text-sm text-muted-foreground">{t`Audit event not found`}</p>
        ) : error ? (
          <ErrorState title={t`Audit event couldn’t be loaded`} error={error} onRetry={onRetry} />
        ) : null}
      </OverlayBody>
      {/* One close control: the header X (IA-27). "Events of this entity" is a row action of
          the list, not a step inside the sheet (IA-2, F-r3-011). */}
    </SideSheet>
  );
}
