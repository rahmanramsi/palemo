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

// Toast viewport is not needed for first paint; toasts raised before it loads are queued by the
// buffered manager (components/ui/toast-manager.ts). Sidebar tooltips are lazy too (sidebar.tsx).
const Toaster = lazyWithRetry(() => import("@/components/ui/toast"));

export function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void activateLocale(detectInitialLocale()).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Render nothing until the first catalog is loaded, to avoid a flash of source-language text.
  if (!ready) return null;

  // Strict CSP (style-src 'self'): Base UI must not inject inline <style> elements; the one rule it
  // would inject (.base-ui-disable-scrollbar) lives in src/styles/base.css instead.
  return (
    <CSPProvider disableStyleElements>
      <I18nProvider i18n={i18n}>
        <GlobalErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              {/* Locale/theme/tone come from /me (PreferencesProvider reads the session). */}
              <PreferencesProvider>
                <RouterProvider router={router} />
                <Suspense fallback={null}>
                  <Toaster />
                </Suspense>
              </PreferencesProvider>
            </SessionProvider>
          </QueryClientProvider>
        </GlobalErrorBoundary>
      </I18nProvider>
    </CSPProvider>
  );
}
