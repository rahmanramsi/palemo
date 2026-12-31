import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { rememberOpened } from "@/features/knowledge/editor/api";
import { knowledgeListRoute } from "@/features/knowledge/queries";

const readingStartsAfterMs = 800;

export function useKnowledgeSelection() {
  const queryClient = useQueryClient();
  const selected = knowledgeListRoute.useSearch().doc ?? null;
  const openedByClick = useLocation({
    select: (location) => location.state.palemoListReader !== undefined,
  });
  const [first, setFirst] = useState(selected);
  if (first === null && selected !== null) setFirst(selected);
  const [chosen, setChosen] = useState(false);
  if (!chosen && selected !== null && (openedByClick || (first !== null && first !== selected)))
    setChosen(true);

  useEffect(() => {
    if (!chosen || selected === null) return;
    const timer = window.setTimeout(
      () => rememberOpened(queryClient, selected),
      readingStartsAfterMs,
    );
    return () => window.clearTimeout(timer);
  }, [chosen, selected, queryClient]);

  return { selected, chosen };
}
