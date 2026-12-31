import { useLingui } from "@lingui/react/macro";

import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";

export function useMineGroupLabels(): Record<MyTaskGroupName, string> {
  const { t } = useLingui();
  return {
    new: t`Recently assigned`,
    today: t`Today`,
    next_week: t({ message: "Next week", context: "personal task group" }),
    later: t`Later`,
  };
}
