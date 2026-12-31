import { getEcopaLoginRedirectUrl } from "@/api/generated/endpoints/ecopa/ecopa";
import { safeRedirectPath } from "@/app/redirect";

const RETURN_TO_MAX = 512;

export function ecopaSignInUrl(redirect: string | undefined): string {
  const path = safeRedirectPath(redirect);
  const returnTo =
    path && path.length <= RETURN_TO_MAX && !path.startsWith("/onboarding/") ? path : undefined;
  return getEcopaLoginRedirectUrl(returnTo ? { return_to: returnTo } : undefined);
}
