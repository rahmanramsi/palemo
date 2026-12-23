import { useLingui } from "@lingui/react/macro";
import { NetworkIcon, Rows3Icon } from "lucide-react";

import { preloadDivisionGoalMap } from "@/features/objectives/goal-map/lazy";
import { ViewToggle } from "@/shared/components/view-toggle";

export type DivisionView = "list" | "map";

export function DivisionViewSwitch({ view }: { view: DivisionView }) {
  const { t } = useLingui();
  return (
    <ViewToggle
      label={t`View`}
      value={view}
      options={[
        {
          value: "list",
          label: t`List`,
          icon: Rows3Icon,
          search: (prev) => ({ ...prev, view: undefined, cursor: undefined }),
        },
        {
          value: "map",
          label: t`Map`,
          icon: NetworkIcon,
          search: (prev) => ({ ...prev, view: "map", cursor: undefined }),
          onIntent: preloadDivisionGoalMap,
        },
      ]}
    />
  );
}
