/**
 * Validates the `?redirect=` target of /login (open-redirect guard): only same-origin, absolute
 * paths are accepted ("/tasks/1?x=y#z"); "//host", "/\host", schemes, control characters and the
 * login page itself are rejected.
 */
export function safeRedirectPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return undefined;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return undefined;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return undefined;
    if (url.pathname === "/login") return undefined;
    return url.pathname + url.search + url.hash;
  } catch {
    return undefined;
  }
}
