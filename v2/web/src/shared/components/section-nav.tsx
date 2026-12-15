import { createLink, type LinkComponent, type LinkComponentProps } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

export function SectionNav({
  label,
  end,
  className,
  children,
}: {
  label: string;
  end?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b", className)}
    >
      <nav aria-label={label}>
        <ul className="flex gap-6">{children}</ul>
      </nav>
      {end ? <div className="pb-2">{end}</div> : null}
    </div>
  );
}

function SectionAnchor({ className, ...props }: ComponentProps<"a">) {
  return (
    <li>
      <a
        {...props}
        className={cn(
          "press -mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-1 text-sm font-medium text-muted-foreground hover:text-foreground data-[status=active]:border-current data-[status=active]:font-semibold data-[status=active]:text-foreground md:min-h-9",
          className,
        )}
      />
    </li>
  );
}

const CreatedSectionLink = createLink(SectionAnchor);

export const SectionNavLink: LinkComponent<typeof SectionAnchor> = (props) => {
  const linkProps = {
    ...props,
    activeOptions: { ...props.activeOptions, includeSearch: false },
  } as LinkComponentProps<typeof SectionAnchor>;
  return <CreatedSectionLink {...linkProps} />;
};
