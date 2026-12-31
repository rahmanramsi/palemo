import { Suspense, type ComponentProps } from "react";

import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const TaskCalendar = lazyWithRetry(() => import("@/features/tasks/calendar/task-calendar"));

export function preloadTaskCalendar() {
  void TaskCalendar.preload();
}

function CalendarSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 max-md:px-3" aria-busy="true">
      <LoadingStatus />
      <SkeletonBlock className="h-9 w-64 pointer-coarse:h-11" />
      <SkeletonBlock className="min-h-0 flex-1 rounded-lg" />
    </div>
  );
}

export function TaskCalendarView(props: ComponentProps<typeof TaskCalendar>) {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <TaskCalendar {...props} />
    </Suspense>
  );
}
