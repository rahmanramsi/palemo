import { Link } from "@tanstack/react-router";

import { useSession } from "@/app/session";
import { useDivisionPrefix } from "@/app/shell/division-prefix";
import { railTileClass, railTileFallback } from "@/app/shell/rail-tile";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useDivisionLookup } from "@/shared/lookups/divisions";

export default function ActiveDivisionTile() {
  const { me } = useSession();
  const activeId = me?.active_division_id ?? null;
  const lookup = useDivisionLookup({ enabled: activeId !== null });
  const prefix = useDivisionPrefix(activeId);
  if (!activeId) return railTileFallback;
  const name = lookup.data?.byId.get(activeId)?.name ?? "";
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<Link to="/tasks" aria-label={name} className={railTileClass} />}>
          <span
            aria-hidden="true"
            className="grid h-9 w-11 place-items-center rounded-md bg-sidebar-active font-numeric text-[0.6875rem] font-bold text-sidebar-active-foreground ring-1 ring-sidebar-border"
          >
            {prefix ?? ""}
          </span>
        </TooltipTrigger>
        <TooltipContent side="right" data-sidebar-tip="">
          {name}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
