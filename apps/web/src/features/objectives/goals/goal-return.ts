import {
  useRouter,
  useRouterState,
  type HistoryState,
  type LinkOptions,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { linkOfAddress } from "@/app/shell/spaces/address";
import { isRecordId } from "@/shared/detail/record-id";

declare module "@tanstack/react-router" {
  interface HistoryState {
    goalReturn?: string | undefined;
    goalReveal?: string | undefined;
  }
}

const returnPaths =
  /^\/(?:division|division\/map|my-kpis|inbox|objectives\/[0-9a-f-]{36}|kpis\/[0-9a-f-]{36})$/i;

export function goalReturnFrom(state: HistoryState): string | null {
  const href: unknown = state.goalReturn;
  if (typeof href !== "string") return null;
  return returnPaths.test(href.split(/[?#]/, 1)[0] ?? "") ? href : null;
}

export function goalRevealFrom(state: HistoryState): string | null {
  const id: unknown = state.goalReveal;
  return typeof id === "string" && isRecordId(id) ? id : null;
}

export function useGoalReturnState(): HistoryState {
  const href = useRouterState({ select: (state) => state.location.href });
  return { goalReturn: href };
}

export function useGoalReturnLink(objectiveId: string) {
  const router = useRouter();
  const href = useRouterState({ select: (s) => goalReturnFrom(s.location.state) });
  const base: LinkOptions = href
    ? (linkOfAddress(router, href) as LinkOptions)
    : { to: "/objectives/$objectiveId", params: { objectiveId } };
  return (revealId?: string): LinkOptions =>
    revealId === undefined ? base : { ...base, state: { goalReveal: revealId } };
}

export function useGoalReveal() {
  const router = useRouter();
  const incoming = useRouterState({ select: (s) => goalRevealFrom(s.location.state) });
  const [reveal, setReveal] = useState<{ id: string } | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  if (incoming !== null && incoming !== taken) {
    setTaken(incoming);
    setReveal({ id: incoming });
  }
  useEffect(() => {
    if (incoming === null) return;
    const { href, state } = router.state.location;
    router.history.replace(href, { ...state, goalReveal: undefined });
  }, [incoming, router]);
  return { reveal, show: (id: string) => setReveal({ id }) };
}
