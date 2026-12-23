import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
  CircleAlertIcon,
  InfoIcon,
  LightbulbIcon,
  OctagonAlertIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";

import type { CalloutKind } from "@/shared/lib/markdown-blocks";
import { markdownClass } from "@/shared/lib/markdown-classes";

export const calloutLabels: Record<CalloutKind, { label: MessageDescriptor; icon: LucideIcon }> = {
  note: { label: msg`Note`, icon: InfoIcon },
  tip: { label: msg`Tip`, icon: LightbulbIcon },
  important: { label: msg`Important`, icon: CircleAlertIcon },
  warning: { label: msg`Warning`, icon: TriangleAlertIcon },
  caution: { label: msg`Caution`, icon: OctagonAlertIcon },
};

export function CalloutLabel({ kind }: { kind: CalloutKind }) {
  const { i18n } = useLingui();
  const { label, icon: Icon } = calloutLabels[kind];
  return (
    <p className={markdownClass.calloutLabel}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {i18n._(label)}
    </p>
  );
}
