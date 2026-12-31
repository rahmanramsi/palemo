import { useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

import { useSession } from "@/app/session";
import { goalsTabOf, shellViewerOf, spaceOf } from "@/app/shell/shell-model";
import { addressToKeep, mayReopen } from "@/app/shell/spaces/address";
import { clearSpacesOfOthers, updateSpaces, withAddress } from "@/app/shell/spaces/memory";
import { useIsMobile } from "@/shared/overlays/use-media-query";

export function useRememberSpaces(): void {
  const router = useRouter();
  const phone = useIsMobile();
  const { me } = useSession();
  const tenantId = me?.tenant.id;
  const userId = me?.user.id;
  const divisionId = me?.active_division_id ?? null;

  const remember = useEffectEvent(() => {
    if (!me) return;
    const { pathname, searchStr } = router.state.location;
    const viewer = shellViewerOf(me);
    const space = spaceOf(viewer, pathname);
    if (!space) return;
    const address = addressToKeep(pathname, searchStr, phone);
    const kept = address && mayReopen(viewer, space, address) ? address : null;
    const goals = kept ? goalsTabOf(pathname) : null;
    updateSpaces({ tenantId: me.tenant.id, userId: me.user.id }, (memory) => ({
      ...(kept ? withAddress(memory, space, divisionId, kept) : memory),
      ...(space === "console" ? {} : { space }),
      ...(goals ? { goals } : {}),
    }));
  });

  useEffect(() => {
    if (tenantId && userId) clearSpacesOfOthers({ tenantId, userId });
  }, [tenantId, userId]);

  useEffect(() => {
    if (!tenantId || !userId) return;
    remember();
    return router.subscribe("onResolved", () => remember());
  }, [router, tenantId, userId, divisionId]);
}
