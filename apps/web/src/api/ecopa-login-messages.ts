import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { EcopaLoginError } from "@/api/generated/model/ecopaLoginError";

const ecopaLoginErrors: Record<EcopaLoginError, MessageDescriptor> = {
  ecopa_disabled: msg`Sign-in with Ecopa is off · Contact an admin`,
  ecopa_state_invalid: msg`Sign-in expired · Try again`,
  ecopa_denied: msg`Sign-in cancelled · Try again`,
  ecopa_token_invalid: msg`Ecopa identity not verified · Try again`,
  ecopa_no_organization: msg`The Ecopa account has no organization yet`,
  workspace_not_ready: msg`Organization not set up · Contact the organization owner`,
  account_disabled: msg`Account disabled · Contact an admin`,
  app_access_revoked: msg`Access removed · Contact the organization owner`,
};

export function ecopaLoginErrorMessage(code: string): MessageDescriptor {
  return Object.hasOwn(ecopaLoginErrors, code)
    ? ecopaLoginErrors[code as EcopaLoginError]
    : msg`Sign-in failed · Try again`;
}
