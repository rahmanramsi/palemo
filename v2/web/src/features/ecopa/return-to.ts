import { getEcopaLoginRedirectUrl } from "@/api/generated/endpoints/ecopa/ecopa";
import { safeRedirectPath } from "@/app/redirect";

/** Contract limit of `return_to` on /auth/ecopa/redirect. */
const RETURN_TO_MAX = 512;

/**
 * URL that starts Ecopa sign-in (plain browser navigation, never fetch). `redirect` is the login
 * page's `?redirect=`: only a same-origin path (no "//", "/\", scheme or control characters) of at
 * most 512 characters is passed on as `return_to`; otherwise the server's default `/` applies.
 */
export function ecopaSignInUrl(redirect: string | undefined): string {
  const path = safeRedirectPath(redirect);
  const returnTo =
    path && path.length <= RETURN_TO_MAX && !path.startsWith("/onboarding/") ? path : undefined;
  return getEcopaLoginRedirectUrl(returnTo ? { return_to: returnTo } : undefined);
}
