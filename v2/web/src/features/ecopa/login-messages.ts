// Messages for `/login?error=<code>` (W9). Only known codes map to text; anything else (hand-edited
// URL) gets a generic message, and the raw value is never rendered.
// - Ecopa callback codes (`EcopaLoginError`): src/api/ecopa-login-messages.ts.
// - Web-only codes set by this app: a session that ended while open (router.ts 401 handler) and
//   an expired onboarding link (onboarding page).
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { ecopaLoginErrorMessage } from "@/api/ecopa-login-messages";

const webCodes: Record<string, MessageDescriptor> = {
  session_expired: msg`Your session has ended. Sign in again to continue.`,
  onboarding_expired: msg`Your organization setup link has expired. Sign in with Ecopa again to continue.`,
  workspace_already_linked: msg`Your organization is already set up in Palemo. Sign in with Ecopa again to join it.`,
};

/** Codes after which a fresh "Sign in with Ecopa" is the obvious next step. */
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

/** Web-only codes are notices (the session or link ended), not a failed sign-in. */
export function isLoginNotice(code: string): boolean {
  return Object.hasOwn(webCodes, code);
}

/** True when signing in again can help (the button reads "Try again with Ecopa"). */
export function isRetryableLoginError(code: string): boolean {
  return retryCodes.has(code);
}
