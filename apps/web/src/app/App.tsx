import { CSPProvider } from "@base-ui/react/csp-provider";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { Suspense, useEffect, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { GlobalErrorBoundary } from "@/app/error-boundary";
import { activateLocale, detectInitialLocale, i18n } from "@/app/i18n";
import { PreferencesProvider } from "@/app/preferences";
import { queryClient } from "@/app/query-client";
import { router } from "@/app/router";
import { SessionProvider } from "@/app/session";

const Toaster = lazyWithRetry(() => import("@/components/ui/toast"));
const ReviewNoteHost = lazyWithRetry(() => import("@/features/tasks/board/review-note-host"));

export function App() {
  const [firstCatalogLoaded, setFirstCatalogLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void activateLocale(detectInitialLocale()).then(() => {
      if (!cancelled) setFirstCatalogLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!firstCatalogLoaded) return null;

  return (
    <CSPProvider disableStyleElements>
      <I18nProvider i18n={i18n}>
        <GlobalErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              <PreferencesProvider>
                <RouterProvider router={router} />
                <Suspense fallback={null}>
                  <Toaster limit={6} />
                  <ReviewNoteHost />
                </Suspense>
              </PreferencesProvider>
            </SessionProvider>
          </QueryClientProvider>
        </GlobalErrorBoundary>
      </I18nProvider>
    </CSPProvider>
  );
}
