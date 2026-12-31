import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { preloadTimeline } from "@/features/projects/timeline/timeline-view";
import { preloadTaskBoard } from "@/features/tasks/board/board-view";

export type ProjectView = "list" | "board" | "timeline";

const preloads: Partial<Record<ProjectView, () => void>> = {
  board: preloadTaskBoard,
  timeline: preloadTimeline,
};

export function ProjectViewTabs({
  view,
  views,
}: {
  view: ProjectView;
  views: readonly ProjectView[];
}) {
  const { t } = useLingui();
  const labels = { list: t`List`, board: t`Board`, timeline: t`Timeline` };
  return (
    <Tabs value={view} className="shrink-0">
      <TabsList aria-label={t`View`} data-task-view-tabs="">
        {views.map((value) => (
          <TabsTrigger
            key={value}
            value={value}
            nativeButton={false}
            className="px-2.5"
            data-task-view={value}
            onPointerEnter={preloads[value]}
            onFocus={preloads[value]}
            render={
              <Link
                from="/projects/$projectId"
                to="."
                search={(current) => ({
                  ...current,
                  view: value === "list" ? undefined : value,
                  cursor: undefined,
                })}
                replace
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
