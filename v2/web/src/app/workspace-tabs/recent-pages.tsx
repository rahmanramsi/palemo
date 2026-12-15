import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { HistoryIcon } from "lucide-react";

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

import { openTab } from "./actions";
import type { Tab } from "./model";
import { useTabsState, type TabsState } from "./store";
import { useTabLabels } from "./titles";

export const RECENT_PAGES_LIMIT = 6;

const accountMenuPaths = new Set(["/settings"]);

const pathOf = (href: string) => href.split(/[?#]/, 1)[0] ?? href;

export function recentTabs(state: TabsState, limit = RECENT_PAGES_LIMIT): Tab[] {
  return state.tabs
    .filter((tab) => tab.id !== state.activeId && !accountMenuPaths.has(pathOf(tab.href)))
    .toSorted((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, limit);
}

export function RecentPagesMenuGroup() {
  const { t } = useLingui();
  const router = useRouter();
  const state = useTabsState();
  const labelOf = useTabLabels(state.activeId);
  const recent = recentTabs(state);
  if (recent.length === 0) return null;
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>{t`Recently opened`}</DropdownMenuLabel>
        {recent.map((tab) => {
          const label = labelOf(tab);
          return (
            <DropdownMenuItem
              key={tab.id}
              render={<a href={tab.href} />}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                openTab(router, tab);
              }}
            >
              <HistoryIcon aria-hidden="true" />
              <span className="min-w-0 truncate">{label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    </>
  );
}
