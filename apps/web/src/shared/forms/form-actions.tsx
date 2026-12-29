import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef, ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap", className)}>
      {children}
    </div>
  );
}

function CancelAnchor({
  className,
  "aria-current": _ariaCurrent,
  ...props
}: ComponentPropsWithRef<"a">) {
  return <a {...props} className={buttonVariants({ variant: "outline", className })} />;
}

export const CancelLink = createLink(CancelAnchor);
