import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { EcopaReconcileErrorCode } from "@/api/generated/model/ecopaReconcileErrorCode";
import type { EcopaReconcileSkipReason } from "@/api/generated/model/ecopaReconcileSkipReason";
import type { EcopaRegistrationMessageCode } from "@/api/generated/model/ecopaRegistrationMessageCode";
import type { EcopaReconcileRunState } from "@/api/generated/model/ecopaReconcileRunState";
import type { EcopaReconcileRunTrigger } from "@/api/generated/model/ecopaReconcileRunTrigger";
import type { EcopaRegistrationStatus } from "@/api/generated/model/ecopaRegistrationStatus";
import type { StatusTone } from "@/shared/display/status-badge";

export const registrationLabels: Record<EcopaRegistrationStatus, MessageDescriptor> = {
  none: msg`Not registered`,
  pending: msg`Waiting for approval`,
  active: msg`Active`,
  rejected: msg`Rejected`,
};

export const registrationTones: Record<EcopaRegistrationStatus, StatusTone> = {
  none: "neutral",
  pending: "at_risk",
  active: "on_track",
  rejected: "danger",
};

export const runStateLabels: Record<EcopaReconcileRunState, MessageDescriptor> = {
  pending: msg`Queued`,
  available: msg`Queued`,
  scheduled: msg`Scheduled`,
  running: msg`Running`,
  retryable: msg`Retrying`,
  completed: msg`Completed`,
  cancelled: msg`Cancelled`,
  discarded: msg`Failed`,
};

export const runStateTones: Record<EcopaReconcileRunState, StatusTone> = {
  pending: "neutral",
  available: "neutral",
  scheduled: "neutral",
  running: "info",
  retryable: "at_risk",
  completed: "on_track",
  cancelled: "neutral",
  discarded: "danger",
};

export const runTriggerLabels: Record<EcopaReconcileRunTrigger, MessageDescriptor> = {
  manual: msg`Manual`,
  periodic: msg`Scheduled`,
};

/** `registration_message_code` (the raw message is operator text, never shown). */
export const registrationMessageLabels: Record<EcopaRegistrationMessageCode, MessageDescriptor> = {
  registration_prepared: msg`Registration prepared`,
  registration_failed: msg`Registration failed`,
  awaiting_approval: msg`Waiting for approval in Ecopa`,
  registration_rejected: msg`Rejected in Ecopa`,
  configured_manually_dev: msg`Configured manually (development only)`,
};

/** `EcopaReconcileRun.error_code` (the raw `error` is operator text, never shown). */
export const reconcileErrorLabels: Record<EcopaReconcileErrorCode, MessageDescriptor> = {
  prerequisites_not_met: msg`Integration not ready`,
  run_in_progress: msg`Another sync was running`,
  ecopa_unreachable: msg`Ecopa unreachable`,
  ecopa_auth_failed: msg`API token rejected by Ecopa`,
  ecopa_error: msg`Ecopa returned an error`,
  ecopa_invalid_response: msg`Invalid response from Ecopa`,
  too_many_revocations: msg`Too many accounts to revoke`,
  invalid_configuration: msg`Invalid Ecopa configuration`,
  internal: msg`Failed`,
};

/** `EcopaReconcileRun.skip_reason`: the prerequisite that was missing when the run was skipped. */
export const reconcileSkipLabels: Record<EcopaReconcileSkipReason, MessageDescriptor> = {
  integration_off: msg`Integration off`,
  registration_inactive: msg`Registration not active`,
  api_token_missing: msg`API token not set`,
  configuration_incomplete: msg`Configuration incomplete`,
  run_in_progress: msg`Another sync was running`,
};

/** Label of a known code; unknown (newer) codes get `fallback`, as the contract asks. */
export function codeLabel<T extends string>(
  labels: Record<T, MessageDescriptor>,
  code: string,
  fallback: MessageDescriptor,
): MessageDescriptor {
  return Object.hasOwn(labels, code) ? labels[code as T] : fallback;
}
