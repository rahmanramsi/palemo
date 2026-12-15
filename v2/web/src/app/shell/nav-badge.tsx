import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { useSession } from "@/app/session";

const MAX_EXACT_PENDING_REVIEWS = 99;

export default function NavBadge({ id, bar = false }: { id: string; bar?: boolean }) {
  "use no memo";
  const { t } = useLingui();
  const count = useSession().me?.pending_reviews_count;
  if (id !== "reviews" || typeof count !== "number" || count < 1) return null;
  const label = count > MAX_EXACT_PENDING_REVIEWS ? `${MAX_EXACT_PENDING_REVIEWS}+` : String(count);
  return (
    <span
      data-nav-badge
      className={cn(
        "absolute grid h-5 min-w-5 place-items-center rounded-full px-1 font-numeric text-xs/none font-bold",
        bar
          ? "-end-1.5 -top-1.5 bg-primary text-primary-foreground"
          : "end-3 top-1/2 -translate-y-1/2 bg-sidebar-active-foreground text-sidebar md:max-lg:end-0.5 md:max-lg:top-0.5 md:max-lg:translate-y-0",
      )}
    >
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">
        <span>, </span>
        {t`${label} waiting`}
      </span>
    </span>
  );
}
