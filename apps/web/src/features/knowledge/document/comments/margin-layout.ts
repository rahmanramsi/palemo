export type MarginCard = { id: string; want: number; height: number };

const GAP = 8;

export const MARGIN_ROOM_PX = 1080;
const TEXT_WIDTH_PX = 624;
const EDGE_PX = 40;
const WIDEST_CARD_PX = 320;

export function marginWidth(room: number): number {
  return Math.min((room - TEXT_WIDTH_PX) / 2 - EDGE_PX, WIDEST_CARD_PX);
}

export function placeCards(
  cards: readonly MarginCard[],
  pinnedId: string | null,
): Map<string, number> {
  const sorted = [...cards].sort((a, b) => a.want - b.want);
  const pinned = Math.max(
    sorted.findIndex((card) => card.id === pinnedId),
    0,
  );
  const tops = new Map<string, number>();
  let bottom = Number.NEGATIVE_INFINITY;
  for (const card of sorted.slice(pinned)) {
    const top = Math.max(card.want, bottom + GAP);
    tops.set(card.id, top);
    bottom = top + card.height;
  }
  let below = sorted[pinned]?.want ?? 0;
  for (const card of sorted.slice(0, pinned).reverse()) {
    const top = Math.min(card.want, below - card.height - GAP);
    tops.set(card.id, top);
    below = top;
  }
  let free = 0;
  for (const card of sorted) {
    const top = Math.max(tops.get(card.id) ?? 0, free);
    tops.set(card.id, top);
    free = top + card.height + GAP;
  }
  return tops;
}
