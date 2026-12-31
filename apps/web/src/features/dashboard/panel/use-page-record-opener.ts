import { useEffect, useEffectEvent } from "react";

import { setRecordOpener, type RecordTarget } from "@/app/shell/open-record";

export function usePageRecordOpener(open: (target: RecordTarget) => boolean): void {
  const openHere = useEffectEvent(open);
  useEffect(() => setRecordOpener((target) => openHere(target)), []);
}
