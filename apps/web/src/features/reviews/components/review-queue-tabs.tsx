import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { Link } from "@tanstack/react-router";

import type { ListMyReviewsStatus } from "@/api/generated/model/listMyReviewsStatus";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

const queueLabels: Record<ListMyReviewsStatus, MessageDescriptor> = {
  pending: msg`Waiting`,
  decided: msg`Decided`,
};

const queueOptions: ListMyReviewsStatus[] = ["pending", "decided"];

export function ReviewQueueTabs() {
  const { i18n } = useLingui();
  return (
    <TabsList aria-label={i18n._(msg`Review queue`)} className="max-sm:w-full">
      {queueOptions.map((value) => (
        <TabsTrigger
          key={value}
          value={value}
          nativeButton={false}
          className="px-3"
          render={
            <Link
              to="/reviews"
              search={(prev) => ({
                ...prev,
                status: value === "decided" ? ("decided" as const) : undefined,
                cursor: undefined,
              })}
              replace
            />
          }
        >
          {i18n._(queueLabels[value])}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
