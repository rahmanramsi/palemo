import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useMatch, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import { lazyWithRetry, resetFailedLazyImports } from "@/shared/lib/lazy";
import { isApiError, isForbiddenError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { meQueryOptions } from "@/app/session";

// Not-found / 403 pages are rare: loaded on demand (access-pages.tsx). The generic error UI below
// stays in the initial bundle because it must render even when a chunk fails to load.
const loadAccessPages = () => import("@/app/access-pages");
const LazyForbidden = lazyWithRetry(() =>
  loadAccessPages().then((m) => ({ default: m.Forbidden })),
);
const LazyNotFound = lazyWithRetry(() => loadAccessPages().then((m) => ({ default: m.NotFound })));

export function NotFound() {
  return (
    <Suspense fallback={null}>
      <LazyNotFound />
    </Suspense>
  );
}

/** Unknown path inside the signed-in layout: rendered in the shell's <main> (nav stays usable). */
export function AppNotFound() {
  return (
    <Suspense fallback={null}>
      <LazyNotFound embedded />
    </Suspense>
  );
}

export function Centered({
  icon,
  children,
  embedded = false,
}: {
  icon: ReactNode;
  children: ReactNode;
  /** Rendered inside the app shell's <main>: no second main landmark / #main id / full height. */
  embedded?: boolean;
}) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  const content = (
    <div className="grid max-w-md justify-items-center gap-3 text-center">
      <span className="grid size-12 place-items-center rounded-xl bg-accent text-accent-foreground">
        {icon}
      </span>
      {children}
    </div>
  );
  if (embedded) return <div className="grid place-items-center px-4 py-16">{content}</div>;
  return (
    <main
      id="main"
      className="grid min-h-dvh place-items-center px-4 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
    >
      {content}
    </main>
  );
}

/**
 * Error boundary of the signed-in layout (`/_app`): its guard loads /me first, so a failure there
 * names what failed, "Profile couldn’t be loaded" (W-26, F-r7-049), not a generic page error.
 */
export function AppLayoutError(props: ErrorComponentProps) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const meFailed = queryClient.getQueryState(meQueryOptions.queryKey)?.status === "error";
  return (
    <AppRouteError {...props} {...(meFailed ? { title: t`Profile couldn’t be loaded` } : {})} />
  );
}

/** Error UI for the signed-in layout itself (full page): 403 → Forbidden, else → RouteError. */
export function AppRouteError(props: ErrorComponentProps & { embedded?: boolean; title?: string }) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  if (isForbiddenError(props.error)) {
    return (
      <Suspense fallback={null}>
        <LazyForbidden requestId={props.error.requestId} embedded={props.embedded ?? false} />
      </Suspense>
    );
  }
  return <RouteError {...props} />;
}

export function RequestId({ requestId }: { requestId: string | undefined }) {
  if (!requestId) return null;
  return (
    <p className="text-xs text-muted-foreground">
      <Trans>
        Request ID <code className="font-numeric break-all select-all">{requestId}</code>
      </Trans>
    </p>
  );
}

/**
 * The router's `defaultErrorComponent`: the boundary of every route without its own. A screen of
 * the signed-in layout fails inside the app shell (sidebar, top bar and navigation stay usable);
 * any other route fails full page. 403 → Forbidden.
 */
export function DefaultRouteError(props: ErrorComponentProps) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  const embedded = useMatch({ from: "/_app", shouldThrow: false }) !== undefined;
  return <AppRouteError {...props} embedded={embedded} />;
}

/** Route error boundary UI. Reporting happens in the router's defaultOnCatch. */
export function RouteError({
  error,
  reset,
  embedded = false,
  title,
}: ErrorComponentProps & { embedded?: boolean; title?: string }) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  const router = useRouter();
  return (
    <ErrorFallback
      embedded={embedded}
      {...(title ? { title } : {})}
      error={error}
      onRetry={() => {
        reset();
        void router.invalidate();
      }}
    />
  );
}

export function ErrorFallback({
  error,
  onRetry,
  embedded = false,
  title,
}: {
  error: unknown;
  onRetry: () => void;
  /** What failed (W-26); default "Page couldn’t be loaded". */
  title?: string;
  /** Inside the app shell's <main> (see Centered). */
  embedded?: boolean;
}) {
  // Error UI renders once per failure: compiler memoization would only add entry chunk bytes.
  "use no memo";
  const { t, i18n } = useLingui();
  const api = isApiError(error);
  return (
    <Centered embedded={embedded} icon={<CircleAlertIcon aria-hidden="true" className="size-6" />}>
      <div role="alert" className="grid gap-3">
        <h1 className="text-2xl font-bold">{title ?? t`Page couldn’t be loaded`}</h1>
        <p className="text-sm text-muted-foreground">
          {api ? i18n._(problemMessage(error)) : t`The error has been reported. Try again.`}
        </p>
        <RequestId requestId={api ? error.requestId : undefined} />
      </div>
      <Button
        className="mt-2"
        onClick={() => {
          // A failed component chunk stays failed until reset (see lazyWithRetry).
          resetFailedLazyImports();
          onRetry();
        }}
      >
        {t`Try again`}
      </Button>
    </Centered>
  );
}
