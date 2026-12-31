import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { useObjectiveAccess } from "@/features/objectives/access";

export interface DivisionArea {
  label: MessageDescriptor;
  to: "/division" | "/divisions";
  parent: boolean;
}

export function useDivisionArea(): DivisionArea {
  const access = useObjectiveAccess();
  return access.ownDivisionIds === null
    ? { label: msg`Divisions`, to: "/divisions", parent: true }
    : { label: msg`Goals`, to: "/division", parent: false };
}
