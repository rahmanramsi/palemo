// Waiting for me / Decided by me, kept in `?status=` (pending is the default and stays out of the
// URL). A filter control, not tabs (IA-5): both narrow the same queue. Changing it drops the cursor.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";

import type { ListMyReviewsStatus } from "@/api/generated/model/listMyReviewsStatus";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

const queueLabels: Record<ListMyReviewsStatus, MessageDescriptor> = {
  pending: msg`Waiting`,
  decided: msg`Decided`,
};

const queueOptions: ListMyReviewsStatus[] = ["pending", "decided"];

export function ReviewQueueFilter({ current }: { current: ListMyReviewsStatus }) {
  const { i18n } = useLingui();
  const list = useListSearch();
  return (
    <div role="search" aria-label={i18n._(msg`Filter reviews`)} className="w-full sm:w-56">
      <SelectField<ListMyReviewsStatus>
        label={i18n._(msg`Show`)}
        value={current}
        options={queueOptions.map((value) => ({ value, label: i18n._(queueLabels[value]) }))}
        onChange={(value) =>
          list.setFilters({ status: value === "decided" ? "decided" : undefined })
        }
      />
    </div>
  );
}
