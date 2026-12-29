const APP_ROUTE = /^\/(objectives|kpis|projects|tasks|knowledge)\/[0-9a-f-]{36}(?:\/[\w-]*)?\/?$/iu;

export function appRouteOf(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.origin !== window.location.origin || !APP_ROUTE.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
