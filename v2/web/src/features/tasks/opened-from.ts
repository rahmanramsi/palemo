import { useLingui } from "@lingui/react/macro";
import { useLocation, useRouter, type AnyRouter, type HistoryState } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { workViewOf } from "@/features/tasks/work-views/model";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { isPlainClick } from "@/shared/lib/plain-click";

export type OpenedFrom = { href: string; entry: number; project?: string };
export type OpenedParent = { entry: number; id: string; key: string };

declare module "@tanstack/react-router" {
  interface HistoryState {
    palemoOpenedFrom?: OpenedFrom;
    palemoParent?: OpenedParent;
    palemoReturn?: true;
  }
}

export type TaskBack = DetailCrumb & { onClick?: (event: MouseEvent<HTMLAnchorElement>) => void };

const isBoardPath = (pathname: string) =>
  pathname === "/tasks" || /^\/projects\/[^/]+$/.test(pathname);

const entryOf = (state: HistoryState): number =>
  (state as { __TSR_index?: number }).__TSR_index ?? -1;

export function openedFromBoard(project: string | undefined) {
  return (state: HistoryState): HistoryState => ({
    palemoOpenedFrom: {
      href: window.location.pathname + window.location.search,
      entry: entryOf(state),
      ...(project === undefined ? {} : { project }),
    },
  });
}

export function openedFromParent({ id, key }: Pick<TaskDetail, "id" | "key">) {
  return (state: HistoryState): HistoryState => ({
    ...keepOpenedFrom(state),
    palemoParent: { entry: entryOf(state), id, key },
  });
}

export function keepOpenedFrom({ palemoOpenedFrom }: HistoryState): HistoryState {
  return palemoOpenedFrom ? { palemoOpenedFrom } : {};
}

function backTo(router: AnyRouter, entry: number, current: number): Pick<TaskBack, "onClick"> {
  if (entry < 0 || entry !== current - 1) return {};
  return {
    onClick: (event) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      router.history.back();
    },
  };
}

export function useOpenedFromBack(): TaskBack | undefined {
  const { t } = useLingui();
  const router = useRouter();
  const viewLabels = useWorkViewLabels();
  const state = useLocation({ select: (l) => l.state });
  const current = entryOf(state);
  const { palemoOpenedFrom: from, palemoParent: parent } = state;
  if (parent) {
    return {
      label: parent.key,
      link: { to: "/tasks/$taskId", params: { taskId: parent.id }, state: keepOpenedFrom },
      ...backTo(router, parent.entry, current),
    };
  }
  if (!from) return undefined;
  const { pathname, search: searchText } = new URL(from.href, window.location.origin);
  if (!isBoardPath(pathname)) return undefined;
  const search = router.options.parseSearch(searchText);
  const view = workViewOf((search as { view?: unknown }).view);
  const viewLabel = view === "all" ? t`Tasks` : viewLabels[view];
  return {
    label: pathname === "/tasks" ? viewLabel : (from.project ?? t`Project`),
    link: {
      to: pathname as "/tasks",
      search,
      state: { palemoReturn: true },
      resetScroll: false,
    },
    ...backTo(router, from.entry, current),
  };
}
