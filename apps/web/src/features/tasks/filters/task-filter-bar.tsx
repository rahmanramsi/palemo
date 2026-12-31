import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { TaskDue, TaskSort } from "@/features/tasks/filters/filter-model";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export const taskDueLabels: Record<TaskDue, MessageDescriptor> = {
  overdue: msg`Overdue`,
  today: msg`Due today`,
  week: msg`Due this week`,
  none: msg`No due date`,
};

export const taskSortLabels: Record<TaskSort, MessageDescriptor> = {
  due: msg`Due date`,
  newest: msg`Newest`,
  title: msg`Title`,
};

export const taskFilterKeys = ["due", "pic", "label", "project"] as const;

export type TaskFilterPanel = {
  count: number;
  panel: ReactNode;
  clearKeys: readonly string[];
};

function ClearFiltersButton({
  count,
  clearKeys,
  className,
}: Pick<TaskFilterPanel, "count" | "clearKeys"> & { className?: string }) {
  const { t } = useLingui();
  const list = useListSearch();
  return (
    <Button
      type="button"
      variant="ghost"
      className={cn("pointer-coarse:h-11", className)}
      disabled={count === 0}
      onClick={() => list.clearFilters(clearKeys)}
      data-task-filter-clear=""
    >
      {t`Clear filters`}
    </Button>
  );
}

export function TaskFilterButton({
  count,
  panel,
  clearKeys,
}: Omit<TaskFilterPanel, "clearKeys"> & { clearKeys?: readonly string[] }) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="relative shrink-0 pointer-coarse:h-11"
            aria-label={count > 0 ? t`Filter, ${count} active` : undefined}
            data-task-filter-button=""
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
        {t`Filter`}
        {count > 0 ? (
          <span className="absolute -end-1.5 -top-1.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[0.6875rem] font-semibold text-primary-foreground tabular-nums">
            {count}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] gap-3 p-3">
        <PopoverHeader className="h-7 flex-row items-center justify-between pointer-coarse:h-11">
          <PopoverTitle>{t`Filter tasks`}</PopoverTitle>
          {clearKeys ? (
            <ClearFiltersButton count={count} clearKeys={clearKeys} className="-me-2 h-7 px-2" />
          ) : null}
        </PopoverHeader>
        <div className="grid gap-3" data-task-filter-panel="">
          {panel}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function TaskFilterDialog({
  filter,
  open,
  onClose,
}: {
  filter: TaskFilterPanel;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Filter tasks`}>
      <OverlayBody>
        <div className="grid gap-4" data-task-filter-panel="">
          {filter.panel}
        </div>
      </OverlayBody>
      <OverlayFooter>
        <ClearFiltersButton count={filter.count} clearKeys={filter.clearKeys} />
        <Button type="button" className="pointer-coarse:h-11" onClick={onClose}>
          {t({ message: "Done", context: "close the filter panel" })}
        </Button>
      </OverlayFooter>
    </ResponsiveDialog>
  );
}

export function DueFilterField({ value }: { value: TaskDue | undefined }) {
  const { t, i18n } = useLingui();
  const list = useListSearch();
  return (
    <SelectField<TaskDue>
      label={t`Due`}
      value={value}
      allLabel={t`Any due date`}
      options={(["overdue", "today", "week", "none"] as const).map((v) => ({
        value: v,
        label: i18n._(taskDueLabels[v]),
      }))}
      onChange={(due) => list.setFilters({ due }, { replace: true })}
    />
  );
}

export function SortField({
  value,
  defaultLabel,
}: {
  value: TaskSort | undefined;
  defaultLabel: string;
}) {
  const { t, i18n } = useLingui();
  const list = useListSearch();
  return (
    <SelectField<TaskSort>
      label={t`Sort`}
      value={value}
      allLabel={defaultLabel}
      options={(["due", "newest", "title"] as const).map((v) => ({
        value: v,
        label: i18n._(taskSortLabels[v]),
      }))}
      onChange={(sort) => list.setFilters({ sort }, { replace: true })}
    />
  );
}
