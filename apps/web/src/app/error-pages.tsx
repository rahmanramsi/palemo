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

const loadAccessPages = () => import("@/app/access-pages");
const LazyForbidden = lazyWithRetry(() =>
  loadAccessPages().then((m) => ({ default: m.Forbidden })),
);
const LeaveUnavailable = lazyWithRetry(() => import("@/app/shell/spaces/leave-unavailable"));
const LazyNotFound = lazyWithRetry(() => loadAccessPages().then((m) => ({ default: m.NotFound })));

export function NotFound() {
  return (
    <Suspense fallback={null}>
      <LazyNotFound />
    </Suspense>
  );
}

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
  retry = false,
}: {
  icon: ReactNode;
  children: ReactNode;
  embedded?: boolean;
  retry?: boolean;
}) {
  "use no memo";
  const content = (
    <div className="grid max-w-md justify-items-center gap-4 text-center">
      <span className="grid size-11 place-items-center rounded-lg bg-muted text-muted-foreground">
        {icon}
      </span>
      {children}
    </div>
  );
  if (embedded)
    return (
      <div className="grid min-h-[calc(var(--page-h)-9rem)] flex-1 place-items-center px-4 pb-[8vh]">
        {content}
        {retry ? null : (
          <Suspense fallback={null}>
            <LeaveUnavailable />
          </Suspense>
        )}
      </div>
    );
  return (
    <main
      id="main"
      className="grid min-h-dvh place-items-center px-4 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
    >
      {content}
    </main>
  );
}

export function AppLayoutError(props: ErrorComponentProps) {
  "use no memo";
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const meFailed = queryClient.getQueryState(meQueryOptions.queryKey)?.status === "error";
  return (
    <AppRouteError {...props} {...(meFailed ? { title: t`Profile couldn’t be loaded` } : {})} />
  );
}

export function AppRouteError(props: ErrorComponentProps & { embedded?: boolean; title?: string }) {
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

export function DefaultRouteError(props: ErrorComponentProps) {
  "use no memo";
  const embedded = useMatch({ from: "/_app", shouldThrow: false }) !== undefined;
  return <AppRouteError {...props} embedded={embedded} />;
}

export function RouteError({
  error,
  reset,
  embedded = false,
  title,
}: ErrorComponentProps & { embedded?: boolean; title?: string }) {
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
  title?: string;
  embedded?: boolean;
}) {
  "use no memo";
  const { t, i18n } = useLingui();
  const api = isApiError(error);
  return (
    <Centered
      retry
      embedded={embedded}
      icon={<CircleAlertIcon aria-hidden="true" className="size-5" />}
    >
      <div role="alert" className="grid gap-1">
        <h1 className="text-base font-semibold">{title ?? t`Page couldn’t be loaded`}</h1>
        <p className="text-sm text-muted-foreground">
          {api ? i18n._(problemMessage(error)) : t`Report sent`}
        </p>
        <RequestId requestId={api ? error.requestId : undefined} />
      </div>
      <Button
        onClick={() => {
          resetFailedLazyImports();
          onRetry();
        }}
      >
        {t`Try again`}
      </Button>
    </Centered>
  );
}
