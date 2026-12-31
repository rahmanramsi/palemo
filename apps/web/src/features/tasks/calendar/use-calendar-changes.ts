import { useQueryClient } from "@tanstack/react-query";

import type { Task } from "@/api/generated/model/task";
import {
  addToCalendar,
  cancelCalendarLoads,
  showOnCalendars,
  type CalendarScope,
} from "@/features/tasks/calendar/calendar-cache";
import { useBarChanges } from "@/features/tasks/calendar/use-bar-changes";
import { useDivisionQuickAdd } from "@/features/tasks/quick-add";

export function useCalendarChanges(scope: CalendarScope) {
  const queryClient = useQueryClient();
  const createBase = useDivisionQuickAdd(scope.divisionId);
  const { create, ...changes } = useBarChanges({
    show: (task) => showOnCalendars(queryClient, task),
    cancelLoads: () => cancelCalendarLoads(queryClient),
    add: (task) => addToCalendar(queryClient, scope, task),
  });
  return {
    ...changes,
    canCreate: createBase !== null,
    create: (title: string, date: string): Promise<Task | null> =>
      createBase ? create({ ...createBase, title, due_date: date }) : Promise.resolve(null),
  };
}
