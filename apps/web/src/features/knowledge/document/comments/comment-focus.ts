const LONGEST_FRAMES = 40;

type Find = () => HTMLElement | null;

export const cardOf = (commentId: string): HTMLElement | null =>
  document.getElementById(`comment-${commentId}`);

export const cardOfMark = (groupId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-comment-thread="${CSS.escape(groupId)}"]`);

export function focusWhenShown(find: Find, otherwise: Find) {
  const from = document.activeElement;
  if (from && from !== document.body && !from.closest("[data-comment-form]")) return;
  let frames = 0;
  const attempt = () => {
    const active = document.activeElement;
    if (active !== from && active !== null && active !== document.body) return;
    const card = find();
    if (card?.checkVisibility({ visibilityProperty: true })) card.focus({ preventScroll: true });
    else if (++frames < LONGEST_FRAMES) requestAnimationFrame(attempt);
    else otherwise()?.focus({ preventScroll: true });
  };
  requestAnimationFrame(attempt);
}
