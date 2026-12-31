import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CalendarDaysIcon, Columns3Icon, ListIcon, type LucideIcon } from "lucide-react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type View = "list" | "board" | "calendar";
type Search = Record<string, unknown>;

const icons: Record<View, LucideIcon> = {
  board: Columns3Icon,
  list: ListIcon,
  calendar: CalendarDaysIcon,
};

export function ViewTabs<T extends View>({
  view,
  order,
  searchFor,
  intents,
  replace = false,
  iconsOnly = false,
}: {
  view: T;
  order: readonly T[];
  searchFor: (view: T, current: Search) => Search;
  intents: Partial<Record<View, () => void>>;
  replace?: boolean;
  iconsOnly?: boolean;
}) {
  const { t } = useLingui();
  const labels: Record<View, string> = { list: t`List`, board: t`Board`, calendar: t`Calendar` };
  return (
    <Tabs value={view} className="shrink-0">
      <TabsList aria-label={t`View`} data-task-view-tabs="">
        {order.map((value) => {
          const Icon: LucideIcon = icons[value];
          return (
            <TabsTrigger
              key={value}
              value={value}
              nativeButton={false}
              className={iconsOnly ? "min-w-10" : "px-2.5"}
              aria-label={iconsOnly ? labels[value] : undefined}
              data-task-view={value}
              onPointerEnter={intents[value]}
              onFocus={intents[value]}
              render={
                <Link
                  to="."
                  search={((current: Search) => searchFor(value, current)) as never}
                  replace={replace}
                  resetScroll={false}
                />
              }
            >
              {iconsOnly ? <Icon aria-hidden="true" /> : labels[value]}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
