import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { EcopaLoginError } from "@/api/generated/model/ecopaLoginError";

const ecopaLoginErrors: Record<EcopaLoginError, MessageDescriptor> = {
  ecopa_disabled: msg`Sign-in with Ecopa is turned off for now. Try again later or contact an admin.`,
  ecopa_state_invalid: msg`Your sign-in expired or was started in another browser. Try again.`,
  ecopa_denied: msg`Sign-in was cancelled or refused by Ecopa. Try again.`,
  ecopa_token_invalid: msg`Your Ecopa identity couldn’t be verified. Try again.`,
  ecopa_no_organization: msg`Your Ecopa account doesn’t belong to an organization yet.`,
  workspace_not_ready: msg`Your organization hasn’t been set up in Palemo yet. Contact the Ecopa organization owner.`,
  account_disabled: msg`Your account is disabled. Contact an admin.`,
  app_access_revoked: msg`Access to Palemo was removed in Ecopa. Contact the Ecopa organization owner.`,
};

export function ecopaLoginErrorMessage(code: string): MessageDescriptor {
  return Object.hasOwn(ecopaLoginErrors, code)
    ? ecopaLoginErrors[code as EcopaLoginError]
    : msg`Sign-in didn’t work. Try again.`;
}
