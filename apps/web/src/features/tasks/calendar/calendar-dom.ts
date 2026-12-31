import type { AnchorBox } from "@/features/tasks/calendar/bar-menu";
import type { MenuPlace } from "@/features/tasks/calendar/calendar-bar";

const FORM_REM = 7;

export const noBox: AnchorBox = { left: 0, top: 0, width: 0, height: 0 };
export const boxOf = (place: MenuPlace): AnchorBox => {
  if (!(place instanceof Element)) return { left: place.x, top: place.y, width: 0, height: 0 };
  const { left, top, width, height } = place.getBoundingClientRect();
  return { left, top, width, height };
};

export const cardIn = (root: HTMLElement | null, taskId: string, segment: string | null = null) =>
  (segment
    ? root?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(segment)}"] [data-card]`)
    : null) ??
  root?.querySelector<HTMLElement>(`[data-card="${CSS.escape(taskId)}"]`) ??
  null;
export const currentStopIn = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>('[data-stop][tabindex="0"]') ?? null;

export function formRoom(scroller: HTMLElement | null, weekly: boolean, slots: number) {
  if (!weekly || !scroller) return { low: 0, high: Math.max(0, slots - 3) };
  const style = getComputedStyle(scroller);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const size = (name: string) => parseFloat(style.getPropertyValue(name)) * rem;
  const low = Math.ceil(scroller.scrollTop / size("--lane-h"));
  const bottom = scroller.scrollTop + scroller.clientHeight;
  const free = bottom - size("--head-h") - size("--day-h") - FORM_REM * rem;
  return { low, high: Math.max(low, Math.floor(free / size("--lane-h"))) };
}
