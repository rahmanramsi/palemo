import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useSearch, type LinkOptions } from "@tanstack/react-router";
import { Suspense, useRef, useState, type ReactNode } from "react";

import { getGetKpiQueryKey } from "@/api/generated/endpoints/kpis/kpis";
import type { Kpi } from "@/api/generated/model/kpi";
import { useSession } from "@/app/session";
import { PanelContext } from "@/features/dashboard/panel/panel-context";
import { PanelPending } from "@/features/dashboard/panel/panel-parts";
import {
  panelRefText,
  panelStackText,
  parsePanelStack,
  stackWith,
  type PanelRef,
} from "@/features/dashboard/panel/panel-ref";
import { SidePanelLayout } from "@/features/dashboard/panel/side-panel";
import { usePageRecordOpener } from "@/features/dashboard/panel/use-page-record-opener";
import { usePanelHistory } from "@/features/dashboard/panel/use-panel-history";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { divisionMembersOptions } from "@/shared/lookups/division-members";
import { useDivisionLookup } from "@/shared/lookups/divisions";

const PanelRecord = lazyWithRetry(() => import("@/features/dashboard/panel/panel-record"));

const PARAM = "show";

const rowOf = (ref: PanelRef | undefined) =>
  ref ? document.querySelector<HTMLElement>(`[data-panel-row="${panelRefText(ref)}"]`) : null;

const connected = (element: Element | null) =>
  element instanceof HTMLElement && element.isConnected && element !== document.body
    ? element
    : null;

function usePanelNames() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const lookup = useDivisionLookup();
  const kindName = (ref: PanelRef) =>
    ref.kind === "kpi" ? t`KPI` : ref.kind === "person" ? t`Person` : t`Division`;
  const nameOf = (ref: PanelRef) => {
    if (ref.kind === "kpi")
      return queryClient.getQueryData<Kpi>(getGetKpiQueryKey(ref.id))?.name ?? kindName(ref);
    if (ref.kind === "division") return lookup.data?.byId.get(ref.id)?.name ?? kindName(ref);
    const members = queryClient.getQueryData(divisionMembersOptions(ref.divisionId).queryKey);
    return members?.members.find((member) => member.id === ref.id)?.name ?? kindName(ref);
  };
  return { kindName, nameOf };
}

function usePageOf(year: number | undefined): (ref: PanelRef) => LinkOptions | null {
  const { me } = useSession();
  return (ref) => {
    if (ref.kind === "kpi") return { to: "/kpis/$kpiId", params: { kpiId: ref.id } };
    if (ref.kind === "division") return { to: "/overview", search: { division: ref.id, year } };
    const readable = ref.id === me?.user.id || me?.permissions.view_dashboard === true;
    return readable
      ? { to: "/scores/$userId", params: { userId: ref.id }, search: { year } }
      : null;
  };
}

export function PanelHost({ children }: { children: ReactNode }) {
  const search = useSearch({ strict: false }) as { show?: string; year?: number };
  const stack = parsePanelStack(search.show);
  const current = stack.at(-1);
  const previous = stack.at(-2);
  const root = stack[0] ? panelRefText(stack[0]) : undefined;
  const history = usePanelHistory(PARAM);
  const { kindName, nameOf } = usePanelNames();
  const pageOf = usePageOf(search.year);
  const usedInPanel = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const [byKeyboard, setByKeyboard] = useState(false);

  const open = (ref: PanelRef) => {
    const inPanel = usedInPanel.current && stack.length > 0;
    const active = document.activeElement;
    if (!inPanel) opener.current = connected(active);
    setByKeyboard(inPanel || active?.matches(":focus-visible") === true);
    void history.show({ [PARAM]: panelStackText(inPanel ? stackWith(stack, ref) : [ref]) });
  };

  usePageRecordOpener((target) => {
    open(target);
    return true;
  });
  const control = { root, open };

  const pop = () => {
    if (stack.length < 2) history.close({ [PARAM]: undefined });
    else void history.replace({ [PARAM]: panelStackText(stack.slice(0, -1)) });
  };

  return (
    <PanelContext value={control}>
      <SidePanelLayout
        content={
          current
            ? {
                id: panelRefText(current),
                label: kindName(current),
                page: pageOf(current),
                back: previous ? { label: nameOf(previous), onBack: pop } : undefined,
                body: (
                  <Suspense fallback={<PanelPending />}>
                    <PanelRecord record={current} year={search.year} onGone={pop} />
                  </Suspense>
                ),
              }
            : null
        }
        onClose={() => history.close({ [PARAM]: undefined })}
        focusOnClose={() => rowOf(stack[0]) ?? connected(opener.current)}
        focusPanelOnOpen={byKeyboard}
        onUse={(inPanel) => {
          usedInPanel.current = inPanel;
        }}
      >
        {children}
      </SidePanelLayout>
    </PanelContext>
  );
}
