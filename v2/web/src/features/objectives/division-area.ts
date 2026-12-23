import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { useObjectiveAccess } from "@/features/objectives/access";

export interface DivisionArea {
  label: MessageDescriptor;
  to: "/division" | "/org";
  parent: boolean;
}

export function useDivisionArea(): DivisionArea {
  const access = useObjectiveAccess();
  return access.ownDivisionIds === null
    ? { label: msg`Divisions`, to: "/org", parent: true }
    : { label: msg`My division`, to: "/division", parent: false };
}

export function useDivisionAreaLabel(): MessageDescriptor {
  return useDivisionArea().label;
}
