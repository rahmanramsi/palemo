import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { useObjectiveAccess } from "@/features/objectives/access";

export interface DivisionArea {
  label: MessageDescriptor;
  to: "/division" | "/org";
  parent: boolean;
}

export function useDivisionArea(): DivisionArea {
  const access = useObjectiveAccess();
  const { role, me } = useSession();
  const nav = navigationFor(role, me?.permissions);
  const entries = [...nav.primary, ...nav.secondary];
  if (!entries.some((item) => item.to === "/division") && entries.some((i) => i.to === "/org")) {
    return { label: msg`Organization`, to: "/org", parent: true };
  }
  return access.ownDivisionIds === null
    ? { label: msg`Divisions`, to: "/division", parent: true }
    : { label: msg`My division`, to: "/division", parent: false };
}

export function useDivisionAreaLabel(): MessageDescriptor {
  return useDivisionArea().label;
}
