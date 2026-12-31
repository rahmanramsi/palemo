import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { cleanTitle, shownTitle } from "@/features/knowledge/document/title-text";

const SAVE_DELAY_MS = 1000;
const RETRY_DELAY_MS = 15_000;

export function useTitle({
  title,
  savedTitle,
  save,
}: {
  title: string;
  savedTitle: () => string;
  save: (title: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");
  const typed = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);

  const unsaved = (): string | null => {
    const text = cleanTitle(typed.current ?? "");
    return text === "" || text === savedTitle() ? null : text;
  };

  const flush = async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) await running.current;
    const text = unsaved();
    if (text === null) {
      setState("idle");
      return true;
    }
    const run = save(text).then(
      () => {
        setState("idle");
        return true;
      },
      () => {
        setState("failed");
        return false;
      },
    );
    running.current = run;
    const saved = await run;
    if (running.current === run) running.current = null;
    return saved;
  };

  const change = (text: string) => {
    typed.current = text;
    setDraft(text);
    setState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const discard = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    typed.current = null;
    setDraft(null);
    setState("idle");
  };

  const leave = async () => {
    const left = typed.current;
    if ((await flush()) && typed.current === left) discard();
  };

  const latestFlush = useRef(flush);
  useLayoutEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => {
    const again = () => void latestFlush.current();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") again();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  useLayoutEffect(() => () => void latestFlush.current(), []);
  useEffect(() => {
    if (state !== "failed") return;
    const again = setInterval(() => void latestFlush.current(), RETRY_DELAY_MS);
    return () => clearInterval(again);
  }, [state]);

  return {
    text: draft ?? shownTitle(title),
    shown: cleanTitle(draft ?? "") || title,
    state,
    change,
    leave,
    flush,
    discard,
    hasUnsaved: () => unsaved() !== null,
  };
}

export type DocumentTitle = ReturnType<typeof useTitle>;
