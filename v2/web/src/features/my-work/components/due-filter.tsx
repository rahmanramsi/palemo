import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";

import type { DueFilter } from "@/features/my-work/queries";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

export const dueLabels: Record<DueFilter, MessageDescriptor> = {
  today: msg`Today`,
  overdue: msg`Overdue`,
  week: msg`This week`,
  all: msg`All open`,
  closed: msg`Done or rejected`,
};

const dueOptions: DueFilter[] = ["today", "overdue", "week", "all", "closed"];

export function DueSelect({ current }: { current: DueFilter }) {
  const { i18n } = useLingui();
  const list = useListSearch();
  return (
    <SelectField<DueFilter>
      label={i18n._(msg`Due`)}
      value={current}
      options={dueOptions.map((value) => ({ value, label: i18n._(dueLabels[value]) }))}
      onChange={(due) => list.setFilters({ due: due ?? "all" })}
    />
  );
}
