// Account sync (reconciliation): POST /platform/ecopa/reconcile (202 job id; 409
// `reconcile_unavailable`) and the runs list (GET …/reconcile/runs, cursor pagination in the URL).
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Link } from "@tanstack/react-router";
import { Trans, useLingui } from "@lingui/react/macro";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import type { EcopaIntegration } from "@/api/generated/model/ecopaIntegration";
import type { EcopaReconcileRun } from "@/api/generated/model/ecopaReconcileRun";
import { Button } from "@/components/ui/button";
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
import { DataTable } from "@/shared/data-table/data-table";
import { HelpPopover, LabelValue } from "@/shared/display/help-popover";
import { RelativeTime } from "@/shared/display/relative-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useFormat } from "@/shared/lib/format";

function Count({ value }: { value: number | null }) {
  const format = useFormat();
  return <>{value === null ? "–" : format.number(value)}</>;
}

/** A run skipped because a prerequisite was unmet or another run covered it (`skip_reason`). */
function isSkipped(run: EcopaReconcileRun): boolean {
  return run.state === "cancelled" && (run.skip_reason !== null || isSkipCode(run.error_code));
}

function isSkipCode(code: string | null): boolean {
  return code === "prerequisites_not_met" || code === "run_in_progress";
}

/** Queued or running again after a failed attempt: `error_code` describes that earlier attempt. */
function isRetrying(run: EcopaReconcileRun): boolean {
  return (
    run.state === "retryable" ||
    run.state === "available" ||
    run.state === "scheduled" ||
    run.state === "running" ||
    run.state === "pending"
  );
}

/**
 * The first unmet sync prerequisite in the current configuration (F-r4-022, W-26): "API token not
 * set" rather than the whole list. Null when sync is available.
 */
function useMissingPrerequisite(integration: EcopaIntegration): string | null {
  const { t } = useLingui();
  if (integration.reconcile_available) return null;
  if (integration.integration_status !== "on") return t`Integration off`;
  if (integration.registration_status !== "active") return t`Registration not active`;
  if (!integration.has_api_token) return t`API token not set`;
  return t`Integration not ready`;
}

/**
 * Why a run was skipped or failed, from its codes (W-26): `skip_reason` / `error_code`, translated;
 * the raw job-queue text is never shown. Unknown (newer) codes get a generic label. A retry in
 * progress names the previous attempt's failure. Null when there is nothing to say.
 */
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
  // Runs recorded before codes existed: the free text is not read (it may be a skip, not a
  // failure), so only a run that ended as failed says so.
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
    <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <RelativeTime timestamp={run.created_at} className="font-medium" />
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
  // A started run is announced as "Sync started" only: the job id is technical (F-r8-041, W-27).
  const [started, setStarted] = useState(false);
  const available = integration.reconcile_available;
  const missing = useMissingPrerequisite(integration);
  const unavailableReason = missing ?? "";
  // Same order as useMissingPrerequisite: the token is the missing step.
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
      () => undefined, // shown by FormErrorAlert
    );
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            aria-disabled={!available || reconcile.isPending || undefined}
            aria-describedby={available ? undefined : "ecopa-reconcile-unavailable"}
            // aria-disabled keeps the button focusable (the reason stays readable); it must also
            // look unavailable, like `disabled` (F-before-049).
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={start}
          >
            <RefreshCwIcon aria-hidden="true" />
            {reconcile.isPending ? t`Starting…` : t`Sync accounts now`}
          </Button>
          <LabelValue label={t`Schedule`} value={t`Daily`} />
          {/* Disabled reason (W-5): read with the button, visible behind "?". */}
          {!available ? (
            <>
              <span id="ecopa-reconcile-unavailable" className="sr-only">
                {unavailableReason}
              </span>
              <HelpPopover label={t`Sync unavailable`} triggerLabel={t`Why sync is unavailable`}>
                <span className="grid gap-2">
                  <span>{unavailableReason}</span>
                  {/* The way to fix it (F-r8-028, W-26): the token is set on the integration page. */}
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
          ) : null}
        </div>

        <p role="status" aria-live="polite" className="min-h-[1lh] text-sm">
          {started ? <Trans>Sync started</Trans> : null}
        </p>
        <FormErrorAlert error={reconcile.error ?? undefined} />
      </div>
      <DataTable<EcopaReconcileRun>
        caption={t`Account sync runs, newest first`}
        errorTitle={t`Sync runs couldn’t be loaded`}
        query={runs}
        getRowKey={(run) => run.id}
        skeletonRows={5}
        columns={[
          {
            id: "created_at",
            header: t`Started`,
            rowHeader: true,
            cell: (run) => <RelativeTime timestamp={run.created_at} />,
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
            cell: (run) => (run.finished_at ? <RelativeTime timestamp={run.finished_at} /> : "–"),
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
        cardSkeletonClassName="h-36"
        empty={<EmptyState kind="no-data" title={t`No sync runs yet`} />}
      />
    </div>
  );
}
