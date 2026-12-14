// Not-found and 403 pages. Kept out of the initial bundle (rarely shown): the router and the app
// layout render them through lazyWithRetry
// (src/shared/lib/lazy.ts, `error-pages.tsx`); feature pages import them directly.
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CompassIcon, ShieldAlertIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Centered } from "@/app/error-pages";
import { homeFor, navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { usePageTitleOverride } from "@/app/shell/use-page-title";
import { PAGE_HEADING_ID } from "@/shared/components/page";

const unavailableTitle = msg`Page not available`;

/**
 * Unknown path, and (embedded) a page this account may not open: the same page with the same tab
 * title, so an admin URL is not revealed by a different message or title (IA-9, D-26).
 * `embedded`: inside the app shell's <main> (signed-in layout, D-26 / IA-28).
 */
export function NotFound({ embedded = false }: { embedded?: boolean }) {
  usePageTitleOverride(unavailableTitle);
  return (
    <Centered embedded={embedded} icon={<CompassIcon aria-hidden="true" className="size-6" />}>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-2xl font-bold">
        <Trans>Page not available</Trans>
      </h1>
      <p className="text-sm text-muted-foreground">
        <Trans>This page doesn’t exist, or you don’t have access to it.</Trans>
      </p>
      <HomeLink />
    </Centered>
  );
}

/** "Go to My work" / "Go to Overview": names the role's start page (W-33, F-r4-051). */
function HomeLink() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { role, me } = useSession();
  const home = homeFor(role);
  const nav = navigationFor(role, me?.permissions);
  const item = [...nav.primary, ...nav.secondary].find((i) => i.to === home.to);
  const areaName = item ? i18n._(item.label) : undefined;
  return (
    <Link {...home} className={buttonVariants({ className: "mt-2" })}>
      {areaName ? t`Go to ${areaName}` : t`Go to home`}
    </Link>
  );
}

/**
 * 403. Inside the app shell (`embedded`, a page this account may not open) it is the same
 * "Page not available" page as an unknown path (IA-9). Full page (the account may not use the app
 * at all, PLAN §3): offers signing in with another account. No request ID (D-26); `requestId` is
 * accepted for existing callers.
 */
export function Forbidden({
  embedded = false,
}: {
  requestId?: string | undefined;
  embedded?: boolean;
}) {
  if (embedded) return <NotFound embedded />;
  return (
    <Centered icon={<ShieldAlertIcon aria-hidden="true" className="size-6" />}>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-2xl font-bold">
        <Trans>You don’t have access</Trans>
      </h1>
      <p className="text-sm text-muted-foreground">
        <Trans>Ask an admin for access.</Trans>
      </p>
      <Link to="/login" className={buttonVariants({ variant: "outline", className: "mt-2" })}>
        <Trans>Sign in with another account</Trans>
      </Link>
    </Centered>
  );
}
