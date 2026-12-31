const MAX_REDIRECT_LENGTH = 2048;
const CONTROL_CHARACTER_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

export function safeRedirectPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > MAX_REDIRECT_LENGTH) return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return undefined;
  if (CONTROL_CHARACTER_OR_BACKSLASH.test(value)) return undefined;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return undefined;
    if (url.pathname === "/login") return undefined;
    return url.pathname + url.search + url.hash;
  } catch {
    return undefined;
  }
}
