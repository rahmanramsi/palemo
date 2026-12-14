import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef, ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

/**
 * The one action row of a page form or an inline section editor (UX §8.2, F-r8-025): children in
 * reading order Cancel → primary, so the primary is last (right) from `sm` and on top below it.
 * Dialogs use `OverlayFooter`, which follows the same order.
 */
export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap", className)}>
      {children}
    </div>
  );
}

/**
 * Outline "Cancel" anchor: leaving a create/edit route for its parent. The router marks a link to
 * a parent path as active, but it is not the current page, so `aria-current` is dropped (F-r8-020).
 */
function CancelAnchor({
  className,
  "aria-current": _ariaCurrent,
  ...props
}: ComponentPropsWithRef<"a">) {
  return <a {...props} className={buttonVariants({ variant: "outline", className })} />;
}

export const CancelLink = createLink(CancelAnchor);
