import { createFileRoute } from "@tanstack/react-router";

import { AppNotFound } from "@/app/error-pages";

// Catch-all inside the signed-in layout: an unknown path shows "Page not available" inside the app
// shell (navigation stays usable, D-26 / IA-28) instead of the bare root not-found page. The
// pathless `_app` layout is never fuzzy-matched, so a `notFoundComponent` there would not apply.
export const Route = createFileRoute("/_app/$")({
  component: AppNotFound,
});
