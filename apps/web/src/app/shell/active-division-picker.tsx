import { useLingui } from "@lingui/react/macro";
import { useNavigate, useRouter } from "@tanstack/react-router";

import { useSwitchActiveDivision } from "@/app/active-division";
import { useSession } from "@/app/session";
import { DivisionLabel, divisionRowClass } from "@/app/shell/division-label";
import { useOtherDivisionsWithUnread } from "@/app/shell/inbox-unread";
import { homeFor, menuItemStaysAfterSwitch } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { PIC_NONE } from "@/features/tasks/filters/filter-model";
import { cn } from "@/shared/lib/utils";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectControl } from "@/shared/pickers/division-select";

const DIVISION_BOUND_SEARCH = new Set([
  "at",
  "cursor",
  "doc",
  "item",
  "kpi",
  "label",
  "member",
  "mission",
  "peek",
  "pic",
  "project",
  "team",
]);

const divisionTriggerClass =
  "press outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-sidebar-accent";

function DivisionOptionLabel({ name, unread }: { name: string; unread: boolean }) {
  const { t } = useLingui();
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{name}</span>
      {unread ? (
        <>
          <span
            aria-hidden="true"
            data-division-unread=""
            className="size-2 shrink-0 rounded-full bg-mark"
          />
          <span className="sr-only">{t`Unread notifications`}</span>
        </>
      ) : null}
    </span>
  );
}

export default function ActiveDivisionPicker() {
  const { t } = useLingui();
  const { me } = useSession();
  const { viewer, active } = useShellState();
  const activeId = me?.active_division_id ?? null;
  const lookup = useDivisionLookup({ enabled: Boolean(me) });
  const switcher = useSwitchActiveDivision();
  const navigate = useNavigate();
  const router = useRouter();
  const otherUnread = useOtherDivisionsWithUnread();
  if (!me || !activeId) return null;
  const options = lookup.data?.options ?? [];
  const activeName = lookup.data?.byId.get(activeId)?.name;
  const known = options.some((o) => o.id === activeId);
  const items = known || !activeName ? options : [{ id: activeId, name: activeName }, ...options];

  const waiting = otherUnread.length > 0;
  const action = waiting
    ? t`Switch division, unread notifications in another division`
    : t`Switch division`;
  const triggerName = activeName ? `${activeName}, ${action}` : action;

  const switchTo = (divisionId: string) => {
    if (divisionId === activeId) return;
    const role = me.memberships.find((m) => m.division_id === divisionId)?.role ?? null;
    const next = { activeDivisionId: divisionId, activeDivisionRole: role };
    const stays = !viewer || menuItemStaysAfterSwitch(viewer, active.item, next);
    switcher.switchTo(divisionId);
    if (!stays) {
      void navigate({ to: homeFor(viewer.tenantRole ?? role).to });
      return;
    }
    const listsOneDivision = router.state.location.pathname === "/overview/overdue-tasks";
    void navigate({
      to: ".",
      replace: true,
      search: (prev: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(prev).filter(
            ([key, value]) =>
              (!DIVISION_BOUND_SEARCH.has(key) || (key === "pic" && value === PIC_NONE)) &&
              !(listsOneDivision && key === "division"),
          ),
        ),
    });
  };

  if (lookup.data?.truncated) {
    return (
      <Popover>
        <PopoverTrigger
          data-slot="division-switcher"
          aria-label={triggerName}
          title={activeName}
          className={cn(divisionRowClass, divisionTriggerClass)}
        >
          <DivisionLabel divisionId={activeId} name={activeName} waiting={waiting} switchable />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
          <DivisionSelectControl
            value={activeId}
            knownLabel={activeName}
            onValueChange={(divisionId) => {
              if (divisionId) switchTo(divisionId);
            }}
            detailOf={(id) => (otherUnread.includes(id) ? t`Unread notifications` : undefined)}
            aria-label={t`Switch division`}
            className="w-full max-w-full pointer-coarse:h-11"
          />
        </PopoverContent>
      </Popover>
    );
  }

  if (items.length < 2) {
    return (
      <div className={divisionRowClass} title={activeName}>
        <DivisionLabel divisionId={activeId} name={activeName} waiting={waiting} />
      </div>
    );
  }

  return (
    <Select<string>
      value={activeId}
      onValueChange={(divisionId) => {
        if (divisionId) switchTo(divisionId);
      }}
    >
      <SelectTrigger
        data-slot="division-switcher"
        aria-label={triggerName}
        title={activeName}
        className={cn(
          divisionRowClass,
          divisionTriggerClass,
          "justify-start border-0 bg-transparent py-0 text-sm data-[size=default]:h-9 dark:bg-transparent dark:hover:bg-sidebar-accent [&>svg:last-child]:hidden",
        )}
      >
        <DivisionLabel divisionId={activeId} name={activeName} waiting={waiting} switchable />
      </SelectTrigger>
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        className="max-w-[min(20rem,calc(100vw-2rem))] min-w-60"
      >
        {items.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            <DivisionOptionLabel name={o.name} unread={otherUnread.includes(o.id)} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
