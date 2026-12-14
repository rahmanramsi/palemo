import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { useSession } from "@/app/session";

/**
 * Pending-review count on the Reviews nav item (sidebar and bottom nav). `/me.pending_reviews_count`
 * is capped at 100 by the API ("99+" above 99). Absolutely positioned inside the item, so it takes
 * no layout space and never shifts the nav (no CLS); the text alternative joins the link's name.
 * Lazy (default export, see LazyNavBadge in sidebar-link.tsx): it is not needed for first paint
 * and appearing later moves nothing; this keeps it out of the entry chunk (bundle budget).
 */
export default function NavBadge({ id, bar = false }: { id: string; bar?: boolean }) {
  // Tiny and re-rendered only with the nav: compiler memoization would only grow the entry chunk.
  "use no memo";
  const { t } = useLingui();
  const count = useSession().me?.pending_reviews_count;
  // Read defensively: an older API may not send the field yet.
  if (id !== "reviews" || typeof count !== "number" || count < 1) return null;
  const label = count > 99 ? "99+" : String(count);
  return (
    <span
      data-nav-badge
      className={cn(
        "absolute grid h-5 min-w-5 place-items-center rounded-full px-1 font-numeric text-xs/none font-bold",
        // Bottom nav: card surface. Sidebar: inverted pill, so it stands out on the tone surface.
        bar
          ? "-end-1.5 -top-1.5 bg-primary text-primary-foreground"
          : "end-3 top-1/2 -translate-y-1/2 bg-sidebar-active-foreground text-sidebar md:max-lg:end-0.5 md:max-lg:top-0.5 md:max-lg:translate-y-0",
      )}
    >
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{t`${label} waiting for review`}</span>
    </span>
  );
}
