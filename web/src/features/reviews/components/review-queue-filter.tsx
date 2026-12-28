import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";

import type { ListMyReviewsStatus } from "@/api/generated/model/listMyReviewsStatus";
import { ViewToggle } from "@/shared/components/view-toggle";

const queueLabels: Record<ListMyReviewsStatus, MessageDescriptor> = {
  pending: msg`Waiting`,
  decided: msg`Decided`,
};

const queueOptions: ListMyReviewsStatus[] = ["pending", "decided"];

export function ReviewQueueFilter({ current }: { current: ListMyReviewsStatus }) {
  const { i18n } = useLingui();
  return (
    <ViewToggle<ListMyReviewsStatus>
      label={i18n._(msg`Show`)}
      value={current}
      options={queueOptions.map((value) => ({
        value,
        label: i18n._(queueLabels[value]),
        search: (prev) => ({
          ...prev,
          status: value === "decided" ? "decided" : undefined,
          cursor: undefined,
        }),
      }))}
    />
  );
}
