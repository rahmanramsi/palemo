import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ListFilterIcon } from "lucide-react";
import type { RefObject } from "react";

import { isNotFoundError } from "@/api/client";
import type { AuditEvent } from "@/api/generated/model/auditEvent";
import { Button } from "@/components/ui/button";
import {
  AuditAction,
  AuditActor,
  AuditEntityLink,
  auditLinkTarget,
  AuditTime,
} from "@/features/audit/components/audit-cells";
import { AuditDiff } from "@/features/audit/components/audit-diff";
import { entityNameOf, entityTypeLabel } from "@/features/audit/labels";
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
  finalFocus,
  event,
  loading,
  error,
  onRetry,
  entityFiltered,
  onShowEntityEvents,
}: {
  open: boolean;
  onClose: () => void;
  finalFocus?: RefObject<HTMLElement | null>;
  event: AuditEvent | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  entityFiltered: string | undefined;
  onShowEntityEvents: (event: AuditEvent) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const target = event ? auditLinkTarget(event) : null;
  const linksToOtherRecord = target !== null && target.id !== event?.entity_id;

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      {...(finalFocus ? { finalFocus } : {})}
      title={t`Audit event`}
      description={event ? <AuditTime event={event} exact /> : undefined}
      className="data-[side=right]:sm:max-w-xl"
    >
      <OverlayBody aria-live="polite">
        {event ? (
          <>
            <DetailSummary
              status={<AuditAction event={event} />}
              facts={[
                { label: t`By`, value: <AuditActor event={event} /> },
                { label: t`Entity type`, value: entityTypeLabel(i18n, event.entity_type) },
                ...(event.entity_id
                  ? [
                      {
                        label: t`Entity ID`,
                        value: <CopyValue value={event.entity_id} copyLabel={t`Copy entity ID`} />,
                      },
                    ]
                  : []),
                ...(entityNameOf(event) || linksToOtherRecord
                  ? [{ label: t`Entity`, value: <AuditEntityLink event={event} /> }]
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
            {event.entity_id && entityFiltered !== event.entity_id ? (
              <Button
                type="button"
                variant="outline"
                className="w-fit pointer-coarse:h-11"
                onClick={() => onShowEntityEvents(event)}
              >
                <ListFilterIcon aria-hidden="true" data-icon="inline-start" />
                {t`All events of this entity`}
              </Button>
            ) : null}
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
    </SideSheet>
  );
}
