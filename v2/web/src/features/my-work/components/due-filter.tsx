// "Due" filter of My work (Today / Overdue / This week / All open), kept in `?due=` (UX §7.1, §9.3).
// A filter control, not tabs (IA-5): it narrows the same list. The title search stays when it changes.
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
};

const dueOptions: DueFilter[] = ["today", "overdue", "week", "all"];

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
