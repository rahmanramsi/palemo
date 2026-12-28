import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { TaskDue, TaskSort } from "@/features/tasks/filters/filter-model";
import { FilterButton } from "@/shared/data-table/filter-button";
import type { FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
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
    <div data-task-filters="">
      <ListToolbar
        label={label}
        leading={leading}
        trailing={trailing}
        search={<ListSearchBox q={q} maxLength={200} placeholder={t`Title or number`} />}
        filter={{
          title: t`Filter tasks`,
          chips,
          fields: (
            <div className="contents" data-task-filter-panel="">
              {panel}
            </div>
          ),
        }}
      />
    </div>
  );
}

export function TaskFilterButton({ count, panel }: { count: number; panel: ReactNode }) {
  const { t } = useLingui();
  return (
    <FilterButton
      count={count}
      title={t`Filter tasks`}
      buttonProps={{ "data-task-filter-button": "" }}
      panelProps={{ "data-task-filter-panel": "" }}
    >
      {panel}
    </FilterButton>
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
