import type { ReactNode, Ref } from "react";

import { cardClass } from "@/shared/components/card";
import { cn } from "@/shared/lib/utils";

export function ListCard({
  id,
  title,
  headingRef,
  action,
  className,
  children,
  ...data
}: {
  id: string;
  title: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
} & Record<`data-${string}`, string>) {
  return (
    <section aria-labelledby={id} className={cn(cardClass, "min-w-0", className)} {...data}>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-2">
        <h2
          id={id}
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 text-base font-semibold [overflow-wrap:anywhere] outline-none"
        >
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
