import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

export const viewAllLinkClass =
  "inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-tone-text underline-offset-4 hover:underline pointer-coarse:min-h-11";

export function ViewAllLabel({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="font-numeric tabular-nums">{children}</span>
      <ArrowRightIcon aria-hidden="true" className="size-4 rtl:-scale-x-100" />
    </>
  );
}
