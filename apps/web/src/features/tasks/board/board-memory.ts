import type { HistoryState } from "@tanstack/react-router";

import type { Task } from "@/api/generated/model/task";
import { pageScroller } from "@/app/shell/page-scroller";

export type AddedCards = Record<string, Task[]>;

export type BoardPosition = {
  entry: string;
  left: number;
  pageTop: number;
  columnTops: Record<string, number>;
  openedCard: string | null;
  added: AddedCards;
};

const MAX_BOARDS = 12;
const positions = new Map<string, BoardPosition>();

export const historyKeyOf = (state: HistoryState | undefined): string =>
  (state as { __TSR_key?: string } | undefined)?.__TSR_key ?? "";

export function rememberBoard(board: string, position: BoardPosition): void {
  positions.delete(board);
  positions.set(board, position);
  const oldest = positions.keys().next().value;
  if (positions.size > MAX_BOARDS && oldest !== undefined) positions.delete(oldest);
}

export function recallBoard(board: string, state: HistoryState): BoardPosition | null {
  const position = positions.get(board);
  if (!position) return null;
  const sameEntry = position.entry !== "" && position.entry === historyKeyOf(state);
  return sameEntry || state.palemoReturn ? position : null;
}

export function forgetCard(taskId: string): void {
  for (const position of positions.values()) {
    position.added = Object.fromEntries(
      Object.entries(position.added).map(([lane, cards]) => [
        lane,
        cards.filter((card) => card.id !== taskId),
      ]),
    );
  }
}

export function currentCards(
  added: AddedCards,
  latest: (taskId: string) => Task | undefined,
): AddedCards {
  return Object.fromEntries(
    Object.entries(added).map(([lane, cards]) => [
      lane,
      cards.flatMap((card) => {
        const task = latest(card.id) ?? card;
        const moved =
          task.status !== card.status ||
          task.board_column_id !== card.board_column_id ||
          Boolean(task.archived_at);
        return moved ? [] : [task];
      }),
    ]),
  );
}

export function readBoardPosition(
  board: HTMLElement,
): Pick<BoardPosition, "left" | "pageTop" | "columnTops"> {
  const columnTops: Record<string, number> = {};
  for (const column of board.querySelectorAll<HTMLElement>("[data-board-column]")) {
    const list = column.querySelector("[data-slot=scroll-area-viewport]");
    const key = column.dataset["boardColumn"];
    if (key && list && list.scrollTop > 0) columnTops[key] = list.scrollTop;
  }
  return { left: board.scrollLeft, pageTop: pageScroller().scrollTop, columnTops };
}
