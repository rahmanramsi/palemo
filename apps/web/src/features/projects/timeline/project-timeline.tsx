import { useLingui } from "@lingui/react/macro";
import { useCallback, useState } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { projectRoute } from "@/features/projects/queries";
import "@/features/tasks/calendar/calendar.css";
import "@/features/projects/timeline/timeline.css";
import { chunksBetween, type TimelineScope } from "@/features/projects/timeline/timeline-cache";
import TimelineCanvas from "@/features/projects/timeline/timeline-canvas";
import { DAY_WIDTH, landingDay } from "@/features/projects/timeline/timeline-dates";
import { dayNo, type TimelineScale } from "@/features/projects/timeline/timeline-days";
import type { TimelineGroupBy } from "@/features/projects/timeline/timeline-rows";
import type { Landing } from "@/features/projects/timeline/timeline-scroll";
import { TimelineSkeleton } from "@/features/projects/timeline/timeline-skeleton";
import { useTimelineTasks } from "@/features/projects/timeline/use-timeline-tasks";
import { CalendarStatus } from "@/features/tasks/calendar/calendar-status";
import { hasTaskFilters, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { ErrorState } from "@/shared/async/error-state";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

export type TimelineProject = Pick<ProjectDetail, "id" | "name" | "division_id" | "finish_date">;
type Patch = { scale?: TimelineScale; group?: "pic" | undefined; date?: string | undefined };

const FIRST_WIDTH = 1200;

export default function ProjectTimeline({
  project,
  canAdd,
  filters,
  status,
  scale,
  groupBy,
  date,
}: {
  project: TimelineProject;
  canAdd: boolean;
  filters: TaskFilters;
  status: TaskStatus | undefined;
  scale: TimelineScale;
  groupBy: TimelineGroupBy;
  date: string | undefined;
}) {
  const { t } = useLingui();
  const navigate = projectRoute.useNavigate();
  const today = todayInZone(useOrgTimeZone());
  const scope: TimelineScope = {
    divisionId: project.division_id,
    projectId: project.id,
    groupBy,
    filters,
    status,
  };
  const [range, setRange] = useState(() => {
    const middle = dayNo(date ?? today);
    const days = Math.ceil(FIRST_WIDTH / DAY_WIDTH[scale]);
    return { from: middle - (date ? 0 : days), to: middle + days };
  });
  const loaded = useTimelineTasks(scope, chunksBetween(range.from, range.to));
  const [shown, setShown] = useState(loaded);
  if (loaded.known && shown !== loaded && !sameTasks(shown, loaded)) setShown(loaded);
  const [landing, setLanding] = useState<Landing | null>(
    date ? { day: dayNo(date), at: "start" } : null,
  );
  if (!landing && loaded.known) {
    const now = dayNo(today);
    const far = landingDay(now, loaded.firstDate, loaded.lastDate);
    setLanding(far === null ? { day: now, at: "today" } : { day: far, at: "start" });
  }

  const onRange = useCallback((from: number, to: number) => setRange({ from, to }), []);
  const patch = (change: Patch) =>
    void navigate({
      search: (prev) => ({ ...prev, ...change }),
      replace: true,
      resetScroll: false,
    });

  if (!loaded.known && !shown.known) {
    if (loaded.error) {
      return (
        <ErrorState
          error={loaded.error}
          title={t`Tasks couldn’t be loaded`}
          onRetry={loaded.retry}
        />
      );
    }
    return <TimelineSkeleton />;
  }
  if (!landing) return <TimelineSkeleton />;
  const current = loaded.known ? loaded : { ...loaded, ...tasksOf(shown) };
  const narrowed = hasTaskFilters(filters) || status !== undefined;
  const isEmpty = loaded.known && current.groups.length === 0 && current.undatedTotal === 0;
  const emptyText = narrowed ? t`No tasks match these filters` : t`No tasks`;
  return (
    <TimelineCanvas
      project={project}
      scope={scope}
      narrowed={narrowed}
      canAdd={canAdd}
      scale={scale}
      date={date}
      today={today}
      landing={landing}
      loaded={current}
      status={<CalendarStatus loaded={loaded} emptyText={isEmpty ? emptyText : null} />}
      onRange={onRange}
      onRest={(next) => patch({ date: next })}
      onScale={(next) => patch({ scale: next })}
      onGroupBy={(next) => patch({ group: next === "assignee" ? "pic" : undefined })}
    />
  );
}

type Loaded = ReturnType<typeof useTimelineTasks>;

const tasksOf = ({ tasks, rows, groups, undatedTotal }: Loaded) => ({
  tasks,
  rows,
  groups,
  undatedTotal,
});

const sameTasks = (a: Loaded, b: Loaded) =>
  a.known === b.known &&
  a.tasks === b.tasks &&
  a.rows === b.rows &&
  a.groups === b.groups &&
  a.undatedTotal === b.undatedTotal;
