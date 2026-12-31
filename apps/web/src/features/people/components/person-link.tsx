import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { openRecord } from "@/app/shell/open-record";
import { personRefText, type PersonRef } from "@/features/people/person-ref";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

export function PersonLink({
  person,
  className,
  children,
}: {
  person: PersonRef;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to="."
      search={(prev) => ({ ...prev, member: personRefText(person) })}
      onClick={(event) => {
        if (isPlainClick(event) && openRecord({ kind: "person", ...person }))
          event.preventDefault();
      }}
      className={cn(
        "relative min-w-0 [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3",
        className,
      )}
    >
      {children}
    </Link>
  );
}
