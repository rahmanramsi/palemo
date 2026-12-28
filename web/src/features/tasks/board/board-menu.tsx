import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  ArchiveIcon,
  Columns3Icon,
  EllipsisIcon,
  RepeatIcon,
  SlidersHorizontalIcon,
  TagIcon,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover } from "@/components/ui/popover";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { preloadRecurringSeries } from "@/features/tasks/recurring/recurring-series-dialogs";
import { FilterPopoverContent } from "@/shared/data-table/filter-button";

export function TaskBoardMenu({
  label,
  showRejected,
  canManageLabels,
  canEditColumns = false,
  filter,
  onDialog,
  onRecurring,
}: {
  label?: string;
  showRejected: boolean;
  canManageLabels: boolean;
  canEditColumns?: boolean;
  filter?: { count: number; panel: ReactNode } | undefined;
  onDialog: (dialog: BoardBarDialog) => void;
  onRecurring?: () => void;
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
            aria-label={label ?? t`More`}
            onPointerEnter={onRecurring ? preloadRecurringSeries : undefined}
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
        {canEditColumns ? (
          <DropdownMenuItem onClick={() => onDialog("columns")} data-board-edit-columns="">
            <Columns3Icon aria-hidden="true" />
            {t`Edit columns`}
          </DropdownMenuItem>
        ) : null}
        {onRecurring ? (
          <DropdownMenuItem onClick={onRecurring} data-board-recurring="">
            <RepeatIcon aria-hidden="true" />
            {t`Recurring`}
          </DropdownMenuItem>
        ) : null}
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
