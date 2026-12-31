import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type TaskView = "list" | "board";
type Search = Record<string, unknown>;

export function ViewTabs({
  view,
  order,
  searchFor,
  replace = false,
  onBoardIntent,
}: {
  view: TaskView;
  order: readonly TaskView[];
  searchFor: (view: TaskView) => Search;
  replace?: boolean;
  onBoardIntent?: () => void;
}) {
  const { t } = useLingui();
  const labels: Record<TaskView, string> = { list: t`List`, board: t`Board` };
  return (
    <Tabs value={view} className="shrink-0">
      <TabsList aria-label={t`View`} data-task-view-tabs="">
        {order.map((value) => (
          <TabsTrigger
            key={value}
            value={value}
            nativeButton={false}
            className="px-2.5"
            data-task-view={value}
            {...(value === "board"
              ? { onPointerEnter: onBoardIntent, onFocus: onBoardIntent }
              : {})}
            render={
              <Link
                to="."
                search={((prev: Search) => ({ ...prev, ...searchFor(value) })) as never}
                replace={replace}
                resetScroll={false}
              />
            }
          >
            {labels[value]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
