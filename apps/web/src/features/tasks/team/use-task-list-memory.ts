import { hashKey } from "@tanstack/react-query";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { pageScroller } from "@/app/shell/page-scroller";
import { historyKeyOf } from "@/features/tasks/board/board-memory";
import { recallTaskList, rememberTaskList } from "@/features/tasks/team/task-list-memory";

const rowLink = (list: HTMLElement | null, taskId: string) =>
  list?.querySelector<HTMLElement>(`[data-task-row="${CSS.escape(taskId)}"] a[data-task-open]`) ??
  null;

export function useTaskListMemory(
  identity: readonly unknown[],
  listRef: RefObject<HTMLElement | null>,
) {
  const list = hashKey(identity);
  const router = useRouter();
  const [recalled] = useState(() => recallTaskList(list, router.state.location.state));
  const [folded, setFolded] = useState<Readonly<Record<string, boolean>>>(recalled?.folded ?? {});
  const [listPath] = useState(() => router.state.location.pathname);
  const entry = useLocation({
    select: (l) => (l.pathname === listPath ? historyKeyOf(l.state) : null),
  });
  const latest = useRef({ list, entry: entry ?? "", folded });
  useLayoutEffect(() => {
    latest.current = { list, entry: entry ?? latest.current.entry, folded };
  }, [list, entry, folded]);

  useEffect(() => {
    if (!recalled) return;
    if (router.state.location.state.palemoReturn) pageScroller().scrollTo({ top: recalled.top });
    const { openedTask } = recalled;
    if (!openedTask) return;
    return claimNavigationFocus(() => {
      const link = rowLink(listRef.current, openedTask);
      link?.closest("[data-task-row]")?.scrollIntoView({ block: "nearest" });
      return link;
    });
  }, [recalled, listRef, router]);

  return {
    folded,
    fold: (group: string, closed: boolean) => setFolded((prev) => ({ ...prev, [group]: closed })),
    rememberOpened: (openedTask: string) => {
      const { list: key, ...position } = latest.current;
      rememberTaskList(key, { ...position, top: pageScroller().scrollTop, openedTask });
    },
  };
}
