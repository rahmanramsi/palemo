import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { TaskDue, TaskSort } from "@/features/tasks/filters/filter-model";
import { FilterChips, type FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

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

export function TaskFilterBar({
  label,
  q,
  leading,
  trailing,
  panel,
  chips,
}: {
  label: string;
  q: string | undefined;
  leading?: ReactNode;
  trailing?: ReactNode;
  panel: ReactNode;
  chips: readonly FilterChip[];
}) {
  const { t } = useLingui();
  return (
    <div role="search" aria-label={label} className="grid gap-2" data-task-filters="">
      <div className="flex flex-wrap items-end gap-2">
        {leading}
        <ListSearchBox
          q={q}
          maxLength={200}
          placeholder={t`Title or number`}
          className="grid min-w-0 flex-1 basis-48 gap-1.5 sm:max-w-xs"
        />
        <TaskFilterButton count={chips.length} panel={panel} />
        {trailing}
      </div>
      <FilterChips chips={chips} />
    </div>
  );
}

export function TaskFilterButton({ count, panel }: { count: number; panel: ReactNode }) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="shrink-0 pointer-coarse:h-11"
            aria-label={count > 0 ? t`Filter, ${count} active` : undefined}
            data-task-filter-button=""
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
        {t`Filter`}
        {count > 0 ? (
          <Badge variant="secondary" className="font-numeric tabular-nums">
            {count}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] gap-3 p-3">
        <PopoverHeader>
          <PopoverTitle>{t`Filter tasks`}</PopoverTitle>
        </PopoverHeader>
        <div className="grid gap-3" data-task-filter-panel="">
          {panel}
        </div>
      </PopoverContent>
    </Popover>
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
