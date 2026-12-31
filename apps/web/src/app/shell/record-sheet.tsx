import { useNavigate } from "@tanstack/react-router";
import { Suspense, useEffect, useEffectEvent } from "react";

import { setFallbackRecordOpener, type RecordTarget } from "@/app/shell/open-record";
import { personRefText } from "@/features/people/person-ref";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const KpiSheet = lazyWithRetry(() => import("@/features/objectives/components/kpi-sheet"));
const PersonSheet = lazyWithRetry(() => import("@/features/people/components/person-sheet"));

export function RecordSheet() {
  const navigate = useNavigate();
  const peek = useOverlayParam("peek");
  const member = useOverlayParam("member");
  const personShown = member.isOpen && !peek.isOpen;
  const kpiMounted = useMountAfterFirstOpen(peek.isOpen);
  const personMounted = useMountAfterFirstOpen(personShown);
  const open = useEffectEvent((target: RecordTarget) => {
    if (target.kind === "kpi") {
      peek.open(target.id);
      return;
    }
    void navigate({
      to: ".",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        peek: undefined,
        member: personRefText(target),
      })) as never,
      state: (prev) => ({ ...prev, palemoOverlay: "member" }),
      resetScroll: false,
    });
  });
  useEffect(
    () =>
      setFallbackRecordOpener((target) => {
        open(target);
        return true;
      }),
    [],
  );
  return (
    <>
      {personMounted ? (
        <Suspense fallback={null}>
          <PersonSheet value={member.value} open={personShown} onClose={member.close} />
        </Suspense>
      ) : null}
      {kpiMounted ? (
        <Suspense fallback={null}>
          <KpiSheet kpiId={peek.value} onClose={peek.close} />
        </Suspense>
      ) : null}
    </>
  );
}
