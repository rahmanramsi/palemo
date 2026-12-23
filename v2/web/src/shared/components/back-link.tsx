import { Trans } from "@lingui/react/macro";
import { createLink } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ComponentPropsWithRef } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

function BackAnchor({
  children: page,
  className,
  "aria-current": _backLinkIsNeverCurrentPage,
  ...props
}: ComponentPropsWithRef<"a">) {
  return (
    <a
      {...props}
      className={buttonVariants({
        variant: "ghost",
        size: "sm",
        className: cn(
          "-ms-2 mb-2 w-fit max-w-full min-w-0 pointer-coarse:h-11 pointer-coarse:px-3",
          className,
        ),
      })}
    >
      <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" className="rtl:-scale-x-100" />
      <span className="truncate">
        <Trans>Back to {page}</Trans>
      </span>
    </a>
  );
}

export const BackLink = createLink(BackAnchor);
