import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { ecopaLoginErrorMessage } from "@/api/ecopa-login-messages";

const webCodes: Record<string, MessageDescriptor> = {
  session_expired: msg`Session ended`,
  onboarding_expired: msg`Link expired · Sign in with Ecopa`,
  workspace_already_linked: msg`Organization already set up in Palemo · Sign in with Ecopa again`,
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
