import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import type { DetailCrumb } from "@/shared/detail/detail-page";

export function TopBarCrumbs({
  crumbs,
  current,
}: {
  crumbs: readonly DetailCrumb[];
  current: string;
}) {
  const { t } = useLingui();
  const parent = crumbs.at(-1);
  if (!parent) return null;
  return (
    <>
      <Link
        {...parent.link}
        activeOptions={{ exact: true }}
        aria-label={parent.label}
        className={buttonVariants({
          variant: "ghost",
          size: "icon",
          className: "text-muted-foreground lg:hidden",
        })}
      >
        <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
      </Link>
      <nav
        aria-label={t`Breadcrumb`}
        data-slot="detail-breadcrumb"
        className="hidden min-w-0 shrink-[4] lg:block"
      >
        <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {crumbs.map((crumb) => (
            <li key={crumb.label} className="flex min-w-0 items-center gap-1.5">
              <Link
                {...crumb.link}
                activeOptions={{ exact: true }}
                title={crumb.label}
                className="max-w-[24ch] min-w-0 truncate rounded-sm underline-offset-4 hover:text-foreground hover:underline"
              >
                {crumb.label}
              </Link>
              <span aria-hidden="true">/</span>
            </li>
          ))}
          <li className="sr-only" aria-current="page">
            {current}
          </li>
        </ol>
      </nav>
    </>
  );
}
