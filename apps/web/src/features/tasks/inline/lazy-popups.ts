import { lazyWithRetry } from "@/shared/lib/lazy";

export const PeopleListPopup = lazyWithRetry(() => import("@/shared/pickers/people-list-popup"));
export const DatePopup = lazyWithRetry(() => import("@/shared/pickers/date-field-popup"));
export const TaskParentPopup = lazyWithRetry(() => import("@/shared/tasks/task-parent-popup"));

export const preloadPeopleList = () => void PeopleListPopup.preload();
export const preloadTaskParentPopup = () => void TaskParentPopup.preload();
export const preloadDatePopup = () => {
  void DatePopup.preload().then((m) => m?.preloadCalendar());
};
