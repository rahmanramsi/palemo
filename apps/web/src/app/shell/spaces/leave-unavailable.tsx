import { useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef } from "react";

import { useSession } from "@/app/session";
import { useBadgeCounts } from "@/app/shell/badge-counts";
import { PAGE_SCROLLER_ID } from "@/app/shell/page-scroller";
import { shellViewerOf, spaceOf } from "@/app/shell/shell-model";
import { addressToKeep, spaceHomeLink } from "@/app/shell/spaces/address";
import {
  readSpaces,
  rememberedAddress,
  updateSpaces,
  withAddress,
} from "@/app/shell/spaces/memory";

export default function LeaveUnavailable() {
  const router = useRouter();
  const { me } = useSession();
  const viewer = me ? shellViewerOf(me) : null;
  const { actualsToFill } = useBadgeCounts(viewer);
  const mark = useRef<HTMLSpanElement>(null);

  const leave = useEffectEvent(() => {
    if (!me || !viewer || !mark.current?.closest(`#${PAGE_SCROLLER_ID}`)) return;
    const owner = { tenantId: me.tenant.id, userId: me.user.id };
    const { pathname, searchStr, state } = router.state.location;
    const space = spaceOf(viewer, pathname);
    if (!space) return;
    const divisionId = viewer.activeDivisionId;
    const address = addressToKeep(pathname, searchStr);
    if (address && rememberedAddress(readSpaces(owner), space, divisionId) === address) {
      updateSpaces(owner, (memory) => withAddress(memory, space, divisionId, null));
    }
    if (!state.palemoRestored) return;
    const home = spaceHomeLink(viewer, space, readSpaces(owner), actualsToFill);
    void router.navigate({ ...home, replace: true } as Parameters<typeof router.navigate>[0]);
  });

  useEffect(() => {
    const timer = setTimeout(() => leave(), 0);
    return () => clearTimeout(timer);
  }, []);

  return <span ref={mark} hidden />;
}
