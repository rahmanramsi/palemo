import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { ecopaLoginErrorMessage } from "@/api/ecopa-login-messages";

const webCodes: Record<string, MessageDescriptor> = {
  session_expired: msg`Your session has ended. Sign in again to continue.`,
  onboarding_expired: msg`Your organization setup link has expired. Sign in with Ecopa again to continue.`,
  workspace_already_linked: msg`Your organization is already set up in Palemo. Sign in with Ecopa again to join it.`,
};

const retryCodes = new Set([
  "ecopa_state_invalid",
  "ecopa_denied",
  "ecopa_token_invalid",
  "session_expired",
  "onboarding_expired",
  "workspace_already_linked",
]);

export function loginErrorMessage(code: string): MessageDescriptor {
  return Object.hasOwn(webCodes, code) ? webCodes[code]! : ecopaLoginErrorMessage(code);
}

export function isLoginNotice(code: string): boolean {
  return Object.hasOwn(webCodes, code);
}

export function isRetryableLoginError(code: string): boolean {
  return retryCodes.has(code);
}
