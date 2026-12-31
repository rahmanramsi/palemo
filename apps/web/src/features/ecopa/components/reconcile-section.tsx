import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Link } from "@tanstack/react-router";
import { Trans, useLingui } from "@lingui/react/macro";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import type { EcopaIntegration } from "@/api/generated/model/ecopaIntegration";
import type { EcopaReconcileRun } from "@/api/generated/model/ecopaReconcileRun";
import { Button } from "@/components/ui/button";
import { EcopaFrame } from "@/features/ecopa/components/ecopa-frame";
import {
  codeLabel,
  reconcileErrorLabels,
  reconcileSkipLabels,
  runStateLabels,
  runStateTones,
  runTriggerLabels,
} from "@/features/ecopa/labels";
import { useRunReconcile } from "@/features/ecopa/mutations";
import { useReconcileRuns } from "@/features/ecopa/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { DataTable } from "@/shared/data-table/data-table";
import { HelpPopover, LabelValue } from "@/shared/display/help-popover";
import { PersonTime } from "@/shared/display/person-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function Count({ value }: { value: number | null }) {
  const format = useFormat();
  return <>{value === null ? "–" : format.number(value)}</>;
}

function isSkipped(run: EcopaReconcileRun): boolean {
  return run.state === "cancelled" && (run.skip_reason !== null || isSkipCode(run.error_code));
}

function isSkipCode(code: string | null): boolean {
  return code === "prerequisites_not_met" || code === "run_in_progress";
}

function isRetrying(run: EcopaReconcileRun): boolean {
  return (
    run.state === "retryable" ||
    run.state === "available" ||
    run.state === "scheduled" ||
    run.state === "running" ||
    run.state === "pending"
  );
}

function useMissingPrerequisite(integration: EcopaIntegration): string | null {
  const { t } = useLingui();
  if (integration.reconcile_available) return null;
  if (integration.integration_status !== "on") return t`Integration off`;
  if (integration.registration_status !== "active") return t`Registration not active`;
  if (!integration.has_api_token) return t`API token not set`;
  return t`Integration not ready`;
}

function useRunReason(run: EcopaReconcileRun): { text: string; failed: boolean } | null {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  if (isSkipped(run)) {
    const text = run.skip_reason
      ? i18n._(codeLabel(reconcileSkipLabels, run.skip_reason, msg`Skipped`))
      : i18n._(codeLabel(reconcileErrorLabels, run.error_code ?? "", msg`Skipped`));
    return { text, failed: false };
  }
  if (run.error_code) {
    const label = i18n._(codeLabel(reconcileErrorLabels, run.error_code, msg`Failed`));
    return isRetrying(run)
      ? { text: t`Previous attempt: ${label}`, failed: false }
      : { text: label, failed: true };
  }
  if (run.error && run.state === "discarded") return { text: t`Failed`, failed: true };
  return null;
}

function RunReason({ run }: { run: EcopaReconcileRun }) {
  const reason = useRunReason(run);
  return <span>{reason ? reason.text : "–"}</span>;
}

function RunState({ run }: { run: EcopaReconcileRun }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  if (isSkipped(run)) return <StatusBadge tone="neutral">{t`Skipped`}</StatusBadge>;
  return (
    <StatusBadge tone={runStateTones[run.state]}>{i18n._(runStateLabels[run.state])}</StatusBadge>
  );
}

function RunCard({ run }: { run: EcopaReconcileRun }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const reason = useRunReason(run);
  return (
    <div className="grid gap-2 px-4 py-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <PersonTime at={run.created_at} className="font-medium" />
        <RunState run={run} />
      </div>
      <p className="text-muted-foreground">{i18n._(runTriggerLabels[run.trigger])}</p>
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            [t`Checked`, run.checked],
            [t`Revoked`, run.revoked],
            [t`Restored`, run.restored],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="grid">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-numeric tabular-nums">
              <Count value={value} />
            </dd>
          </div>
        ))}
      </dl>
      {reason ? (
        <p className={reason.failed ? "text-destructive" : "text-muted-foreground"}>
          {reason.text}
        </p>
      ) : null}
    </div>
  );
}

export function ReconcileSection({ integration }: { integration: EcopaIntegration }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const runs = useReconcileRuns(true);
  const reconcile = useRunReconcile();
  const [started, setStarted] = useState(false);
  const available = integration.reconcile_available;
  const missing = useMissingPrerequisite(integration);
  const unavailableReason = missing ?? "";
  const missingToken =
    !available &&
    integration.integration_status === "on" &&
    integration.registration_status === "active" &&
    !integration.has_api_token;

  const start = () => {
    if (reconcile.isPending || !available) return;
    setStarted(false);
    reconcile.run().then(
      () => setStarted(true),
      () => undefined,
    );
  };

  return (
    <EcopaFrame
      page="sync"
      beside={
        <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1">
          <p role="status" aria-live="polite" className="text-sm">
            {started ? <Trans>Sync started</Trans> : null}
          </p>
          <LabelValue
            className="h-auto rounded-none bg-transparent px-0 text-sm"
            label={t`Schedule`}
            value={t`Daily`}
          />
        </div>
      }
      actions={
        <>
          {available ? null : (
            <>
              <span id="ecopa-reconcile-unavailable" className="sr-only">
                {unavailableReason}
              </span>
              <HelpPopover label={t`Sync unavailable`} triggerLabel={t`Why sync is unavailable`}>
                <span className="grid gap-2">
                  <span>{unavailableReason}</span>
                  {missingToken ? (
                    <Link
                      to="/platform/ecopa"
                      hash="ecopa-token-heading"
                      className="justify-self-start font-medium text-foreground underline underline-offset-4"
                    >
                      {t`Set API token`}
                    </Link>
                  ) : null}
                </span>
              </HelpPopover>
            </>
          )}
          <Button
            type="button"
            aria-disabled={!available || reconcile.isPending || undefined}
            aria-describedby={available ? undefined : "ecopa-reconcile-unavailable"}
            className={cn(
              barActionSizeClass,
              "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
            )}
            onClick={start}
          >
            <BarActionLabel
              icon={RefreshCwIcon}
              label={reconcile.isPending ? t`Starting…` : t`Sync accounts now`}
            />
          </Button>
        </>
      }
    >
      <FormErrorAlert error={reconcile.error ?? undefined} />
      <DataTable<EcopaReconcileRun>
        caption={t`Account sync runs, newest first`}
        errorTitle={t`Sync runs couldn’t be loaded`}
        query={runs}
        getRowKey={(run) => run.id}
        cardsBelow="container"
        narrow="rows"
        skeletonRows={5}
        columns={[
          {
            id: "created_at",
            header: t`Started`,
            rowHeader: true,
            cell: (run) => <PersonTime at={run.created_at} />,
          },
          {
            id: "trigger",
            header: t`Trigger`,
            cell: (run) => i18n._(runTriggerLabels[run.trigger]),
          },
          { id: "state", header: t`Status`, cell: (run) => <RunState run={run} /> },
          {
            id: "finished_at",
            header: t`Finished`,
            cell: (run) => (run.finished_at ? <PersonTime at={run.finished_at} /> : "–"),
          },
          {
            id: "checked",
            header: t`Checked`,
            align: "end",
            cell: (r) => <Count value={r.checked} />,
          },
          {
            id: "revoked",
            header: t`Revoked`,
            align: "end",
            cell: (r) => <Count value={r.revoked} />,
          },
          {
            id: "restored",
            header: t`Restored`,
            align: "end",
            cell: (r) => <Count value={r.restored} />,
          },
          {
            id: "error",
            header: t`Reason`,
            className: "max-w-64",
            cell: (run) => <RunReason run={run} />,
          },
        ]}
        renderCard={(run) => <RunCard run={run} />}
        cardSkeletonClassName="h-34"
        empty={<EmptyState kind="no-data" title={t`No sync runs yet`} />}
      />
    </EcopaFrame>
  );
}
