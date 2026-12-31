const arrowKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;
type ArrowKey = (typeof arrowKeys)[number];

export const isArrowKey = (key: string): key is ArrowKey =>
  (arrowKeys as readonly string[]).includes(key);

const linksIn = (column: Element) => [
  ...column.querySelectorAll<HTMLElement>("[data-board-card] a[data-board-open]"),
];

export function nextCardLink(key: ArrowKey, link: HTMLElement): HTMLElement | null {
  const column = link.closest("[data-board-column]");
  const board = link.closest("[data-board]");
  if (!column || !board) return null;
  const links = linksIn(column);
  const at = links.indexOf(link);
  if (key === "ArrowUp") return links[at - 1] ?? null;
  if (key === "ArrowDown") return links[at + 1] ?? null;
  const filled = [...board.querySelectorAll("[data-board-column]")].filter(
    (other) => linksIn(other).length > 0,
  );
  const next = filled[filled.indexOf(column) + (key === "ArrowRight" ? 1 : -1)];
  if (!next) return null;
  const others = linksIn(next);
  return others[Math.min(at, others.length - 1)] ?? null;
}
