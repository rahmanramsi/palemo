// "View all <children> (n)" under a capped child list on a detail page (D-12). The router `Link`
// stays at the call site (typed `from`/`search`); this file holds the one look and content.
import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Class for the `<Link>` that opens the full child list (`?tasks=all`, `?kpis=all`, …). */
export const viewAllLinkClass =
  "inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-tone-text underline-offset-4 hover:underline pointer-coarse:min-h-11";

/** Content of the link: the whole translated text with its count, then the arrow. */
export function ViewAllLabel({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="font-numeric tabular-nums">{children}</span>
      <ArrowRightIcon aria-hidden="true" className="size-4 rtl:-scale-x-100" />
    </>
  );
}
