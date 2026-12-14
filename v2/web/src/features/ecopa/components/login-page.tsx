// Sign-in page (W9, ECOPA.md §6). Outside the app shell. GET /auth/config (public) decides what is
// offered: "Sign in with Ecopa" is a plain link to /auth/ecopa/redirect (full page navigation, the
// server answers 302 to Ecopa). The dev login exists only in development builds (lazy, removed
// from dist). `?error=` and `?signed_out=` are mapped to known messages only.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, LogInIcon } from "lucide-react";
import { Suspense, useEffect, useId, useRef } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { useGetAuthConfig } from "@/api/generated/endpoints/session/session";
import { BrandMark } from "@/app/shell/brand-mark";
import { LanguageMenu, ThemeMenu } from "@/app/shell/lazy-preference-menus";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import {
  isLoginNotice,
  isRetryableLoginError,
  loginErrorMessage,
} from "@/features/ecopa/login-messages";
import { ecopaSignInUrl } from "@/features/ecopa/return-to";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { safeExternalUrl } from "@/shared/lib/safe-url";

// Dev sign-in only exists in development builds: in production `import.meta.env.DEV` is false, so
// this import (and the whole form) is removed from dist.
const DevLoginForm = import.meta.env.DEV
  ? lazyWithRetry(() => import("@/app/dev-login-form"))
  : null;

export function LoginPage() {
  const { t } = useLingui();
  const devHeadingId = useId();
  const search = useSearch({ from: "/login" });
  const config = useGetAuthConfig({ query: { staleTime: 5 * 60_000 } });
  const ecopaEnabled = config.data?.ecopa_enabled === true;
  // Dev builds: also when /auth/config fails (API not running) so local work is never blocked.
  const showDevLogin =
    DevLoginForm !== null &&
    (config.data?.dev_login_enabled === true || (config.isError && !config.data));
  const retry = search.error ? isRetryableLoginError(search.error) : false;

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex justify-end gap-1 p-3">
        <LanguageMenu />
        <ThemeMenu />
      </div>
      {/* Phones: card at the top, so a taller loaded state grows downward without moving it (CLS). */}
      <main
        id="main"
        className="grid items-start justify-items-center px-4 pt-4 pb-16 md:items-center md:pt-0"
      >
        <div className="grid w-full max-w-sm gap-5 rounded-xl border bg-card p-6 shadow-popover md:p-8">
          <div className="grid gap-3">
            <BrandMark />
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em]">
              {t`Sign in`}
            </h1>
          </div>
          {search.error ? <LoginErrorAlert code={search.error} /> : null}
          {!search.error && search.signed_out ? (
            <SignedOutNotice
              scope={search.signed_out}
              ecopaLogoutUrl={
                search.idp === "ecopa" ? safeExternalUrl(config.data?.ecopa_logout_url) : undefined
              }
            />
          ) : null}

          {config.isPending ? (
            <div className="grid gap-3">
              <SkeletonBlock className="h-10 pointer-coarse:h-11" />
              <LoadingStatus />
            </div>
          ) : ecopaEnabled ? (
            <div className="grid gap-3">
              <a
                href={ecopaSignInUrl(search.redirect)}
                className={buttonVariants({ size: "lg", className: "w-full" })}
              >
                <LogInIcon aria-hidden="true" />
                {retry ? t`Try again with Ecopa` : t`Sign in with Ecopa`}
              </a>
            </div>
          ) : config.isError ? (
            showDevLogin ? null : (
              <ErrorState error={config.error} onRetry={() => void config.refetch()} />
            )
          ) : showDevLogin ? null : (
            <p className="text-sm text-muted-foreground" role="status">
              <Trans>Sign-in isn’t available right now. Try again later or contact an admin.</Trans>
            </p>
          )}

          {DevLoginForm && showDevLogin ? (
            <section aria-labelledby={devHeadingId} className="grid gap-3 border-t pt-4">
              <h2 id={devHeadingId} className="text-sm font-semibold">
                <Trans>Development sign-in</Trans>
              </h2>
              <Suspense fallback={<div className="min-h-21 pointer-coarse:min-h-22" />}>
                <DevLoginForm redirectTo={search.redirect} />
              </Suspense>
            </section>
          ) : null}
        </div>
      </main>
    </div>
  );
}

/** role="alert" and focused once, so screen readers and keyboard users land on the reason. */
function LoginErrorAlert({ code }: { code: string }) {
  const { i18n } = useLinguiRuntime();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [code]);
  // A session or setup link that ended is a notice; only Ecopa callback codes are a failed sign-in.
  const notice = isLoginNotice(code);
  return (
    <Alert
      ref={ref}
      tabIndex={-1}
      variant={notice ? "default" : "destructive"}
      role="alert"
      className="outline-none"
    >
      {notice ? <InfoIcon aria-hidden="true" /> : <CircleAlertIcon aria-hidden="true" />}
      <AlertTitle>
        {notice ? <Trans>Sign in again</Trans> : <Trans>Couldn’t sign you in</Trans>}
      </AlertTitle>
      <AlertDescription>{i18n._(loginErrorMessage(code))}</AlertDescription>
    </Alert>
  );
}

function SignedOutNotice({
  scope,
  ecopaLogoutUrl,
}: {
  scope: "this_device" | "all_devices";
  ecopaLogoutUrl: string | undefined;
}) {
  return (
    <Alert role="status">
      <CircleCheckIcon aria-hidden="true" />
      <AlertTitle>
        {scope === "all_devices" ? (
          <Trans>You’re signed out on all devices.</Trans>
        ) : (
          <Trans>You’re signed out.</Trans>
        )}
      </AlertTitle>
      {ecopaLogoutUrl ? (
        <AlertDescription>
          <p>
            <Trans>Your Ecopa session may still be active in this browser.</Trans>{" "}
            <a
              href={ecopaLogoutUrl}
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4"
            >
              <Trans>Also sign out of Ecopa</Trans>
            </a>
          </p>
        </AlertDescription>
      ) : null}
    </Alert>
  );
}
