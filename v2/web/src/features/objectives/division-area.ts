import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { useObjectiveAccess } from "@/features/objectives/access";

export interface DivisionArea {
  /** Area name for the eyebrow, the first crumb and back links. */
  label: MessageDescriptor;
  /** Where the area starts: the division list (/division) or, for admins, Organization (/org). */
  to: "/division" | "/org";
  /**
   * The area is a level above the division (Organization, the Divisions list): the eyebrow links
   * to it. "My division" has nothing above the division, so no link (F-r3-065: no two crumbs that
   * open the same page).
   */
  parent: boolean;
}

/**
 * The navigation area that owns the division pages (W-15, IA-13): "My division" for users who work
 * in their own divisions, "Divisions" for managers (every division, a list to open), and
 * "Organization" for roles whose navigation reaches divisions only through Organization (admins).
 */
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

/** Name of the area (see useDivisionArea). */
export function useDivisionAreaLabel(): MessageDescriptor {
  return useDivisionArea().label;
}
