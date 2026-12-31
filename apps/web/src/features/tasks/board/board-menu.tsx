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
import { useState } from "react";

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
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { TaskFilterDialog, type TaskFilterPanel } from "@/features/tasks/filters/task-filter-bar";
import { preloadRecurringSeries } from "@/features/tasks/recurring/recurring-series-dialogs";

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
  showRejected: boolean | undefined;
  canManageLabels: boolean;
  canEditColumns?: boolean;
  filter?: TaskFilterPanel | undefined;
  onDialog: (dialog: BoardBarDialog) => void;
  onRecurring?: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [filterOpen, setFilterOpen] = useState(false);
  const name = label ?? t`More`;
  const filtered = filter?.count ?? 0;
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative shrink-0 text-muted-foreground pointer-coarse:size-11"
            aria-label={filtered ? t`${name}, ${filtered} filters active` : name}
            onPointerEnter={onRecurring ? preloadRecurringSeries : undefined}
            data-task-board-menu=""
          />
        }
      >
        <EllipsisIcon aria-hidden="true" />
        {filtered ? (
          <span
            aria-hidden="true"
            className="absolute end-1.5 top-1.5 size-2 rounded-full bg-mark"
            data-task-filter-dot=""
          />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {filter ? (
          <>
            <DropdownMenuItem onClick={() => setFilterOpen(true)} data-task-filter-item="">
              <SlidersHorizontalIcon aria-hidden="true" />
              {t`Filter tasks`}
              {filter.count > 0 ? (
                <Badge variant="secondary" className="ms-auto font-numeric tabular-nums">
                  {filter.count}
                </Badge>
              ) : null}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {showRejected === undefined ? null : (
          <>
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
          </>
        )}
        <DropdownMenuItem onClick={() => onDialog("archive")} data-board-archive="">
          <ArchiveIcon aria-hidden="true" />
          {t`Open archive`}
        </DropdownMenuItem>
        {canManageLabels ? (
          <DropdownMenuItem onClick={() => onDialog("labels")} data-board-labels="">
            <TagIcon aria-hidden="true" />
            {t`Manage labels`}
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
            {t`Open recurring series`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  if (!filter) return menu;
  return (
    <>
      {menu}
      <TaskFilterDialog filter={filter} open={filterOpen} onClose={() => setFilterOpen(false)} />
    </>
  );
}
