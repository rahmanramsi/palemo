import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useSearch, type LinkOptions } from "@tanstack/react-router";
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { getGetKpiQueryKey } from "@/api/generated/endpoints/kpis/kpis";
import { getGetObjectiveQueryKey } from "@/api/generated/endpoints/objectives/objectives";
import type { Kpi } from "@/api/generated/model/kpi";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { useSession } from "@/app/session";
import { setRecordOpener } from "@/app/shell/open-record";
import { PanelPending } from "@/features/dashboard/panel/panel-parts";
import { SidePanelLayout } from "@/features/dashboard/panel/side-panel";
import { usePanelHistory } from "@/features/dashboard/panel/use-panel-history";
import {
  GoalPanelContext,
  GoalSourceContext,
  type GoalSource,
} from "@/features/objectives/goals/goal-panel-context";
import { goalPageOf } from "@/features/objectives/goals/goal-link";
import {
  goalRefText,
  goalStackText,
  goalStackWith,
  parseGoalStack,
  type GoalRef,
} from "@/features/objectives/goals/goal-ref";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { divisionMembersOptions } from "@/shared/lookups/division-members";

const GoalRecord = lazyWithRetry(() => import("@/features/objectives/goals/goal-record"));

const PARAM = "show";

const connected = (element: Element | null) =>
  element instanceof HTMLElement && element.isConnected && element !== document.body
    ? element
    : null;

export const goalRowOf = (text: string | undefined) =>
  text ? document.querySelector<HTMLElement>(`[data-goal-row="${CSS.escape(text)}"]`) : null;

function useGoalNames(source: GoalSource | null) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const kindNames = {
    kpi: t`KPI`,
    objective: t`Objective`,
    mission: t`Mission`,
    division: t`Division`,
    person: t`Person`,
  };
  const known = (ref: GoalRef): string | undefined => {
    if (ref.kind === "kpi") return queryClient.getQueryData<Kpi>(getGetKpiQueryKey(ref.id))?.name;
    if (ref.kind === "objective")
      return queryClient.getQueryData<ObjectiveDetail>(getGetObjectiveQueryKey(ref.id))?.name;
    if (ref.kind === "person")
      return queryClient
        .getQueryData(divisionMembersOptions(ref.divisionId).queryKey)
        ?.members.find((member) => member.id === ref.id)?.name;
    const divisions = source?.divisions ?? [];
    if (ref.kind === "division") return divisions.find((d) => d.id === ref.id)?.name;
    return divisions
      .flatMap((division) => division.missions)
      .find((item) => item.mission.id === ref.id)?.mission.text;
  };
  return (ref: GoalRef) => known(ref) ?? kindNames[ref.kind];
}

function usePageOf(
  source: GoalSource | null,
  year: number | undefined,
): (ref: GoalRef) => LinkOptions | null {
  const { me } = useSession();
  return (ref) => {
    if (ref.kind === "kpi" || ref.kind === "objective") return goalPageOf(ref);
    if (ref.kind === "mission") return null;
    if (ref.kind === "division") {
      const division = source?.divisions.find((item) => item.id === ref.id);
      return division?.permissions.can_view_dashboard === true
        ? { to: "/overview", search: { division: ref.id, year } }
        : null;
    }
    const readable = ref.id === me?.user.id || me?.permissions.view_dashboard === true;
    return readable
      ? { to: "/scores/$userId", params: { userId: ref.id }, search: { year } }
      : null;
  };
}

export function GoalPanelHost({
  source = null,
  children,
}: {
  source?: GoalSource | null;
  children: ReactNode;
}) {
  const search = useSearch({ strict: false }) as { show?: string; year?: number };
  const stack = parseGoalStack(search.show);
  const current = stack.at(-1);
  const previous = stack.at(-2);
  const rootText = stack[0] ? goalRefText(stack[0]) : null;
  const currentText = current ? goalRefText(current) : null;
  const history = usePanelHistory(PARAM);
  const nameOf = useGoalNames(source);
  const pageOf = usePageOf(source, search.year);
  const usedInPanel = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const [byKeyboard, setByKeyboard] = useState(false);

  const show = (refs: readonly GoalRef[]) => history.show({ [PARAM]: goalStackText(refs) });
  const open = (ref: GoalRef) => {
    const inPanel = usedInPanel.current && stack.length > 0;
    const active = document.activeElement;
    if (!inPanel) opener.current = connected(active);
    setByKeyboard(inPanel || active?.matches(":focus-visible") === true);
    void show(inPanel ? goalStackWith(stack, ref) : [ref]);
  };
  const follow = (ref: GoalRef) => {
    setByKeyboard(false);
    if (stack.length > 0) void show([ref]);
  };
  const latestRef = useRef({ open, follow });
  useLayoutEffect(() => {
    latestRef.current = { open, follow };
  });
  useEffect(
    () =>
      setRecordOpener((target) => {
        latestRef.current.open(target);
        return true;
      }),
    [],
  );
  const control = useMemo(
    () => ({
      root: rootText,
      current: currentText,
      open: (ref: GoalRef) => latestRef.current.open(ref),
      follow: (ref: GoalRef) => latestRef.current.follow(ref),
    }),
    [rootText, currentText],
  );

  const close = () => history.close({ [PARAM]: undefined });
  const pop = () => {
    if (stack.length < 2) close();
    else void history.replace({ [PARAM]: goalStackText(stack.slice(0, -1)) });
  };

  return (
    <GoalPanelContext value={control}>
      <GoalSourceContext value={source}>
        <SidePanelLayout
          content={
            current && currentText
              ? {
                  id: currentText,
                  label: nameOf(current),
                  page: pageOf(current),
                  back: previous ? { label: nameOf(previous), onBack: pop } : undefined,
                  body: (
                    <Suspense fallback={<PanelPending />}>
                      <GoalRecord target={current} year={search.year} onGone={pop} />
                    </Suspense>
                  ),
                }
              : null
          }
          onClose={close}
          focusOnClose={() =>
            goalRowOf(currentText ?? undefined) ??
            goalRowOf(rootText ?? undefined) ??
            connected(opener.current)
          }
          focusPanelOnOpen={byKeyboard}
          onUse={(inPanel) => {
            usedInPanel.current = inPanel;
          }}
        >
          {children}
        </SidePanelLayout>
      </GoalSourceContext>
    </GoalPanelContext>
  );
}
