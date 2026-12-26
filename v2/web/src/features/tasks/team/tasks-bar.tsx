import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  ArchiveIcon,
  ChevronDownIcon,
  EllipsisIcon,
  EyeIcon,
  LayersIcon,
  RepeatIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  TagIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover } from "@/components/ui/popover";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { preloadRecurringSeries } from "@/features/tasks/recurring/recurring-series-dialogs";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { workViewIds, workViewSearch, type WorkViewId } from "@/features/tasks/work-views/model";
import { FilterPopoverContent } from "@/shared/data-table/filter-button";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";

export const TASK_SEARCH_MAX_LENGTH = 200;

const viewIcons: Record<WorkViewId, LucideIcon> = {
  all: LayersIcon,
  assigned: UserCheckIcon,
  followed: EyeIcon,
};

export function TaskViewPicker({ view }: { view: WorkViewId }) {
  const { t } = useLingui();
  const labels = useWorkViewLabels();
  const navigate = useNavigate();
  const Icon = viewIcons[view];
  const current = labels[view];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="min-w-0 shrink pointer-coarse:h-11"
            aria-label={t`View: ${current}`}
            data-task-view-picker=""
          />
        }
      >
        <Icon aria-hidden="true" data-icon="inline-start" className="max-md:hidden" />
        <span className="min-w-0 truncate">{current}</span>
        <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup
          value={view}
          onValueChange={(next: WorkViewId) =>
            void navigate({
              to: ".",
              search: (prev: Record<string, unknown>) => ({
                ...prev,
                view: workViewSearch(next).view,
                task: undefined,
              }),
              resetScroll: false,
            })
          }
        >
          {workViewIds.map((id) => {
            const ItemIcon = viewIcons[id];
            return (
              <DropdownMenuRadioItem key={id} value={id} closeOnClick>
                <ItemIcon aria-hidden="true" />
                {labels[id]}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type SearchState = "resting" | "opened" | "closed";

export function PhoneViewAndSearch({ view, q }: { view: WorkViewId; q: string | undefined }) {
  const { t } = useLingui();
  const list = useListSearch();
  const [state, setState] = useState<SearchState>("resting");
  if (state === "opened" || q !== undefined) {
    return (
      <ListSearchBox
        q={q}
        maxLength={TASK_SEARCH_MAX_LENGTH}
        placeholder={t`Title or number`}
        className="min-w-0 flex-1"
        autoFocus={state === "opened"}
        onFocus={() => setState("opened")}
        onClose={() => {
          setState("closed");
          if (q !== undefined) list.setFilters({ q: undefined }, { replace: true });
        }}
      />
    );
  }
  return (
    <>
      <TaskViewPicker view={view} />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="ms-auto"
        aria-label={t`Search`}
        autoFocus={state === "closed"}
        onFocus={() => setState("resting")}
        onClick={() => setState("opened")}
        data-task-search-button=""
      >
        <SearchIcon aria-hidden="true" />
      </Button>
    </>
  );
}

export function TaskBoardMenu({
  showRejected,
  canManageLabels,
  filter,
  onDialog,
  onRecurring,
}: {
  showRejected: boolean;
  canManageLabels: boolean;
  filter?: { count: number; panel: ReactNode } | undefined;
  onDialog: (dialog: BoardBarDialog) => void;
  onRecurring: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 pointer-coarse:size-11"
            aria-label={t`More`}
            onPointerEnter={preloadRecurringSeries}
            data-task-board-menu=""
          />
        }
      >
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {filter ? (
          <>
            <DropdownMenuItem onClick={() => setFilterOpen(true)} data-task-filter-item="">
              <SlidersHorizontalIcon aria-hidden="true" />
              {t`Filter`}
              {filter.count > 0 ? (
                <Badge variant="secondary" className="ms-auto font-numeric tabular-nums">
                  {filter.count}
                </Badge>
              ) : null}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuCheckboxItem
          checked={showRejected}
          onCheckedChange={(checked: boolean) =>
            void navigate({
              to: ".",
              search: (prev: Record<string, unknown>) => ({
                ...prev,
                rejected: checked ? ("show" as const) : undefined,
              }),
              resetScroll: false,
              replace: true,
            })
          }
          data-board-rejected=""
        >
          {t`Show Rejected`}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onDialog("archive")} data-board-archive="">
          <ArchiveIcon aria-hidden="true" />
          {t({ message: "Archive", context: "board archived cards" })}
        </DropdownMenuItem>
        {canManageLabels ? (
          <DropdownMenuItem onClick={() => onDialog("labels")} data-board-labels="">
            <TagIcon aria-hidden="true" />
            {t`Labels`}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onRecurring} data-board-recurring="">
          <RepeatIcon aria-hidden="true" />
          {t`Recurring`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  if (!filter) return menu;
  return (
    <>
      {menu}
      <Popover open={filterOpen} onOpenChange={setFilterOpen}>
        <FilterPopoverContent
          title={t`Filter tasks`}
          align="end"
          anchor={triggerRef}
          finalFocus={triggerRef}
          panelProps={{ "data-task-filter-panel": "" }}
        >
          {filter.panel}
        </FilterPopoverContent>
      </Popover>
    </>
  );
}
