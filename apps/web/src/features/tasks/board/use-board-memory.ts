import { hashKey, useQueryClient } from "@tanstack/react-query";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { pageScroller } from "@/app/shell/page-scroller";
import {
  currentCards,
  historyKeyOf,
  readBoardPosition,
  recallBoard,
  rememberBoard,
  type AddedCards,
} from "@/features/tasks/board/board-memory";
import { asTask } from "@/features/tasks/board/board-pages";
import { taskQueryKey } from "@/features/tasks/queries";

const cardLink = (board: HTMLElement | null, taskId: string) =>
  board?.querySelector<HTMLElement>(`[data-board-card="${CSS.escape(taskId)}"] a[href]`) ?? null;

function bringIntoView(element: HTMLElement, board: HTMLElement) {
  const card = element.closest("[data-board-card]") ?? element;
  const list = card.closest("[data-slot=scroll-area-viewport]") ?? board;
  const box = card.getBoundingClientRect();
  const column = list.getBoundingClientRect();
  const frame = board.getBoundingClientRect();
  const page = pageScroller().getBoundingClientRect();
  const visible =
    box.bottom > column.top &&
    box.top < column.bottom &&
    box.right > frame.left &&
    box.left < frame.right &&
    box.bottom > page.top &&
    box.top < page.bottom;
  if (!visible) card.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function useBoardMemory(
  boardIdentity: readonly unknown[],
  boardRef: RefObject<HTMLElement | null>,
  shown: boolean,
) {
  const board = hashKey(boardIdentity);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [recalled] = useState(() => recallBoard(board, router.state.location.state));
  const [added, setAdded] = useState<AddedCards>(() =>
    recalled
      ? currentCards(recalled.added, (id) => {
          const detail = queryClient.getQueryData<TaskDetail>(taskQueryKey(id));
          return detail && asTask(detail);
        })
      : {},
  );
  const [boardPath] = useState(() => router.state.location.pathname);
  const entry = useLocation({
    select: (l) => (l.pathname === boardPath ? historyKeyOf(l.state) : null),
  });
  const latest = useRef({ board, entry: entry ?? "", added, openedCard: null as string | null });
  useLayoutEffect(() => {
    latest.current.board = board;
    latest.current.added = added;
    if (entry !== null) latest.current.entry = entry;
  }, [board, entry, added]);

  const remember = () => {
    const element = boardRef.current;
    if (!element) return;
    const { board: key, ...position } = latest.current;
    rememberBoard(key, { ...position, ...readBoardPosition(element) });
  };
  const rememberOnLeave = useRef(remember);
  useLayoutEffect(() => {
    rememberOnLeave.current = remember;
  });

  useLayoutEffect(() => {
    const element = boardRef.current;
    if (!shown || !element) return;
    if (recalled) {
      element.scrollLeft = recalled.left;
      for (const column of element.querySelectorAll<HTMLElement>("[data-board-column]")) {
        const top = recalled.columnTops[column.dataset["boardColumn"] ?? ""];
        const list = column.querySelector("[data-slot=scroll-area-viewport]");
        if (top !== undefined && list) list.scrollTop = top;
      }
    }
    return () => rememberOnLeave.current();
  }, [recalled, shown, boardRef]);

  useEffect(() => {
    if (!shown || !recalled) return;
    if (router.state.location.state.palemoReturn) {
      pageScroller().scrollTo({ top: recalled.pageTop });
    }
    const { openedCard } = recalled;
    if (!openedCard) return;
    return claimNavigationFocus(() => {
      const element = boardRef.current;
      const link = cardLink(element, openedCard);
      if (link && element) bringIntoView(link, element);
      return link;
    });
  }, [recalled, shown, boardRef, router]);

  return {
    added,
    setAdded,
    rememberOpened: (taskId: string) => {
      latest.current.openedCard = taskId;
      remember();
    },
  };
}
