import { ChevronsUpDownIcon } from "lucide-react";

import { useDivisionPrefix } from "@/app/shell/division-prefix";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { SkeletonText } from "@/shared/async/skeletons";

export const divisionRowClass =
  "flex h-9 min-w-0 items-center gap-2 rounded-md pl-0.5 pr-1.5 text-start text-sm font-medium text-foreground group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:pr-0.5 pointer-coarse:h-11 pointer-coarse:data-[size=default]:h-11 pointer-coarse:group-data-[collapsible=icon]:w-11 pointer-coarse:group-data-[collapsible=icon]:justify-center";

export function divisionInitials(prefix: string | undefined): string {
  return Array.from(prefix ?? "")
    .slice(0, 3)
    .join("");
}

export function DivisionLabel({
  divisionId,
  name,
  waiting,
  switchable = false,
}: {
  divisionId: string;
  name: string | undefined;
  waiting: boolean;
  switchable?: boolean;
}) {
  const prefix = useDivisionPrefix(divisionId);
  return (
    <>
      <span
        aria-hidden="true"
        className="relative grid size-7 shrink-0 place-items-center rounded-md bg-primary font-numeric text-[0.625rem] font-semibold text-primary-foreground"
      >
        {divisionInitials(prefix)}
        {waiting ? <WaitingDot className="-end-1 -top-1 ring-sidebar" /> : null}
      </span>
      <span className="min-w-0 truncate group-data-[collapsible=icon]:hidden">
        {name ?? <SkeletonText width="6rem" className="h-4" />}
      </span>
      {switchable ? (
        <ChevronsUpDownIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
        />
      ) : null}
    </>
  );
}
