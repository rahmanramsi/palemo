import { useReactFlow } from "@xyflow/react";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { GoalLayout, Viewport } from "@/features/objectives/goal-map/layout";
import {
  easeOut,
  goalCardsAt,
  goalMapMotionMs,
  isGoalMotionStill,
  settledGoalCards,
  startGoalMotion,
  viewportAt,
  type GoalCard,
} from "@/features/objectives/goal-map/motion";

export type GoalMapReveal = { parentId: string; childId?: string };

type ViewportFor = (layout: GoalLayout) => Viewport | null;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useGoalMapMotion({
  layout,
  reveal,
  openingViewport,
  revealViewport,
}: {
  layout: GoalLayout;
  reveal: GoalMapReveal | null;
  openingViewport: ViewportFor;
  revealViewport: (layout: GoalLayout, reveal: GoalMapReveal) => Viewport | null;
}) {
  const flow = useReactFlow();
  const [cards, setCards] = useState<GoalCard[]>(() =>
    goalCardsAt(layout, startGoalMotion([], layout), 0),
  );
  const shown = useRef(cards);
  const opened = useRef(false);
  const seenReveal = useRef<GoalMapReveal | null>(null);
  const pendingReveal = useRef<GoalMapReveal | null>(null);
  const viewportFor = useRef({ openingViewport, revealViewport });

  useLayoutEffect(() => {
    viewportFor.current = { openingViewport, revealViewport };
  });

  useLayoutEffect(() => {
    const show = (next: GoalCard[]) => {
      shown.current = next;
      setCards(next);
    };
    if (seenReveal.current !== reveal) {
      seenReveal.current = reveal;
      pendingReveal.current = reveal;
    }
    if (!opened.current) {
      const viewport = layout.measured ? viewportFor.current.openingViewport(layout) : null;
      if (!viewport) return;
      opened.current = true;
      void flow.setViewport(viewport);
      const revealed = pendingReveal.current
        ? viewportFor.current.revealViewport(layout, pendingReveal.current)
        : null;
      if (revealed) void flow.setViewport(revealed);
      pendingReveal.current = null;
      show(settledGoalCards(layout));
      return;
    }

    const motion = startGoalMotion(shown.current, layout);
    if (!layout.measured) {
      show(goalCardsAt(layout, motion, 0));
      return;
    }

    const panFrom = flow.getViewport();
    const panTo = pendingReveal.current
      ? viewportFor.current.revealViewport(layout, pendingReveal.current)
      : null;
    const pans = panTo !== null && (panTo.x !== panFrom.x || panTo.y !== panFrom.y);
    if (prefersReducedMotion() || (!pans && isGoalMotionStill(layout, motion))) {
      pendingReveal.current = null;
      show(settledGoalCards(layout));
      if (pans) void flow.setViewport(panTo);
      return;
    }

    show(goalCardsAt(layout, motion, 0));
    const startedAt = performance.now();
    let request = 0;
    const tick = (now: number) => {
      const elapsed = (now - startedAt) / goalMapMotionMs;
      const progress = easeOut(elapsed);
      flushSync(() => show(goalCardsAt(layout, motion, progress)));
      if (pans && pendingReveal.current)
        void flow.setViewport(viewportAt(panFrom, panTo, progress));
      if (elapsed < 1) request = requestAnimationFrame(tick);
      else pendingReveal.current = null;
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [layout, reveal, flow]);

  const stopPan = () => {
    pendingReveal.current = null;
  };

  return { cards, stopPan };
}
