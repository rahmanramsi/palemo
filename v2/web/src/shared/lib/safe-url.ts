/**
 * External URL from the API (e.g. `/me.ecopa_profile_url`, `/auth/config.ecopa_logout_url`) as a
 * link target: only absolute http(s) URLs pass (defense in depth against `javascript:`/`data:`).
 */
export function safeExternalUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
