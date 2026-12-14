// Links between an object's sibling pages (IA-19, IA-28, IA-36): a <nav> of links with
// aria-current="page" (set by Link when active), never role="tablist". Active = underline + bold.
// One component for every section nav (organization, Ecopa, division), so they cannot diverge.
import { createLink, type LinkComponent, type LinkComponentProps } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

export function SectionNav({
  label,
  end,
  className,
  children,
}: {
  /** Accessible name of the <nav>, e.g. "Organization". */
  label: string;
  /** Optional control at the end of the row (e.g. a switcher). */
  end?: ReactNode;
  className?: string;
  /** `<SectionNavLink>`s; each is wrapped in a list item. */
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

/**
 * A sibling-page link (renders its own <li>). Search params never decide which page is active
 * (`includeSearch: false`), so a filtered or paged page keeps its current link; pass
 * `activeOptions={{ exact: true }}` for a parent path.
 */
export const SectionNavLink: LinkComponent<typeof SectionAnchor> = (props) => {
  // The generic props of the wrapper equal the created link's (TanStack's documented pattern); the
  // cast only drops the generic parameters that TypeScript cannot relate here.
  const linkProps = {
    ...props,
    activeOptions: { ...props.activeOptions, includeSearch: false },
  } as LinkComponentProps<typeof SectionAnchor>;
  return <CreatedSectionLink {...linkProps} />;
};
