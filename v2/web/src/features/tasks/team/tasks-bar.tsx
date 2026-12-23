import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArchiveIcon,
  ChevronDownIcon,
  EllipsisIcon,
  EyeIcon,
  GaugeIcon,
  LayersIcon,
  RepeatIcon,
  TagIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { preloadRecurringSeries } from "@/features/tasks/recurring/recurring-series-dialogs";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { workViewIds, workViewSearch, type WorkViewId } from "@/features/tasks/work-views/model";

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
        <Icon aria-hidden="true" data-icon="inline-start" />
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

export function KpiButton({ count, more }: { count: number; more: boolean }) {
  const { t } = useLingui();
  if (count === 0) return null;
  const shown = more ? `${count}+` : String(count);
  return (
    <Link
      to="/my-kpis"
      aria-label={plural(count, { one: "# KPI to update", other: "# KPIs to update" })}
      className={buttonVariants({ variant: "outline", className: "shrink-0 pointer-coarse:h-11" })}
      data-task-kpi-button=""
    >
      <GaugeIcon aria-hidden="true" data-icon="inline-start" />
      {t`KPI`}
      <Badge variant="secondary" className="font-numeric tabular-nums">
        {shown}
      </Badge>
    </Link>
  );
}

export function TaskBoardMenu({
  showRejected,
  canManageLabels,
  onDialog,
  onRecurring,
}: {
  showRejected: boolean;
  canManageLabels: boolean;
  onDialog: (dialog: BoardBarDialog) => void;
  onRecurring: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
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
}
