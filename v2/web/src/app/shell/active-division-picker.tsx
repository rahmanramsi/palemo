import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";

import { useSwitchActiveDivision } from "@/app/active-division";
import { useSession } from "@/app/session";
import { useDivisionPrefix } from "@/app/shell/division-prefix";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PIC_NONE } from "@/features/tasks/filters/filter-model";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectControl } from "@/shared/pickers/division-select";

const DIVISION_BOUND_SEARCH = new Set(["cursor", "project", "label", "pic", "team", "mission"]);

const tileTriggerClass =
  "press grid size-11 place-items-center rounded-lg border-0 bg-transparent p-0 outline-none hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-sidebar-ring data-popup-open:bg-sidebar-accent dark:bg-transparent [&>svg]:hidden";

function PrefixTile({ prefix }: { prefix: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-9 w-11 place-items-center rounded-md bg-sidebar-active font-numeric text-[0.6875rem] font-bold text-sidebar-active-foreground ring-1 ring-sidebar-border"
    >
      {prefix ?? ""}
    </span>
  );
}

function ActiveDivisionPickerTile() {
  const { t } = useLingui();
  const { me } = useSession();
  const activeId = me?.active_division_id ?? null;
  const lookup = useDivisionLookup({ enabled: Boolean(me) });
  const switcher = useSwitchActiveDivision();
  const navigate = useNavigate();
  const prefix = useDivisionPrefix(activeId);
  if (!me || !activeId) return null;
  const options = lookup.data?.options ?? [];
  const activeName = lookup.data?.byId.get(activeId)?.name;
  const known = options.some((o) => o.id === activeId);
  const items = known || !activeName ? options : [{ id: activeId, name: activeName }, ...options];
  const label = activeName ?? (lookup.isPending ? t`Loading…` : t`Division`);

  const switchTo = (divisionId: string) => {
    if (divisionId === activeId) return;
    switcher.switchTo(divisionId);
    void navigate({
      to: ".",
      replace: true,
      search: (prev: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(prev).filter(
            ([key, value]) =>
              !DIVISION_BOUND_SEARCH.has(key) || (key === "pic" && value === PIC_NONE),
          ),
        ),
    });
  };

  const tip = (
    <TooltipContent side="right" data-sidebar-tip="">
      {label}
    </TooltipContent>
  );

  if (lookup.data?.truncated) {
    return (
      <Popover>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                data-slot="division-switcher"
                aria-label={t`Switch division`}
                className={tileTriggerClass}
              />
            }
          >
            <PrefixTile prefix={prefix} />
          </TooltipTrigger>
          {tip}
        </Tooltip>
        <PopoverContent side="right" align="start" className="w-72 max-w-[calc(100vw-2rem)]">
          <DivisionSelectControl
            value={activeId}
            knownLabel={activeName}
            onValueChange={(divisionId) => {
              if (divisionId) switchTo(divisionId);
            }}
            aria-label={t`Switch division`}
            className="w-full max-w-full pointer-coarse:h-11"
          />
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Select<string>
      value={activeId}
      onValueChange={(divisionId) => {
        if (divisionId) switchTo(divisionId);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <SelectTrigger
              className={tileTriggerClass}
              data-slot="division-switcher"
              aria-label={t`Switch division`}
            />
          }
        >
          <PrefixTile prefix={prefix} />
        </TooltipTrigger>
        {tip}
      </Tooltip>
      <SelectContent
        side="right"
        align="start"
        alignItemWithTrigger={false}
        className="max-w-[min(20rem,calc(100vw-2rem))]"
      >
        {items.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{o.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function ActiveDivisionPicker() {
  return (
    <TooltipProvider>
      <ActiveDivisionPickerTile />
    </TooltipProvider>
  );
}
