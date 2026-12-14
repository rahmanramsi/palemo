import { createLink } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ComponentPropsWithRef } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

function BackAnchor({
  children,
  className,
  // The router marks a link to a parent path active; Back is never the current page (F-r8-020).
  "aria-current": _ariaCurrent,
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
      <span className="truncate">{children}</span>
    </a>
  );
}

/**
 * "← <parent>" above the page <h1> on create/edit and detail routes (IA-16). A typed router Link;
 * the label names the destination (W-33), e.g. "Projects" or the division's name.
 */
export const BackLink = createLink(BackAnchor);
