import { ChevronsUpDownIcon } from "lucide-react";

import { useDivisionPrefix } from "@/app/shell/division-prefix";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { SkeletonText } from "@/shared/async/skeletons";
import { divisionInitials } from "@/shared/display/division-tile";

export const divisionRowClass =
  "flex h-9 min-w-0 items-center gap-2 rounded-md pl-0.5 pr-1.5 text-start text-sm font-medium text-foreground pointer-coarse:h-11 pointer-coarse:data-[size=default]:h-11";

export function DivisionLabel({
  divisionId,
  name,
  waiting,
  switchable = false,
  compact = false,
}: {
  divisionId: string;
  name: string | undefined;
  waiting: boolean;
  switchable?: boolean;
  compact?: boolean;
}) {
  const prefix = useDivisionPrefix(divisionId);
  return (
    <>
      <span
        aria-hidden="true"
        className="relative grid size-7 shrink-0 place-items-center rounded-md bg-foreground/10 font-numeric text-[0.625rem] font-semibold text-foreground"
      >
        {divisionInitials(prefix)}
        {waiting ? <WaitingDot className="-end-1 -top-1 ring-sidebar" /> : null}
      </span>
      {compact ? null : (
        <span className="min-w-0 truncate">
          {name ?? <SkeletonText width="6rem" className="h-4" />}
        </span>
      )}
      {switchable && !compact ? (
        <ChevronsUpDownIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      ) : null}
    </>
  );
}
