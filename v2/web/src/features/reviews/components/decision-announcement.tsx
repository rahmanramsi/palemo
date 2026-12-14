// "Task approved. 3 remaining." after a decision (UX §5.2). The decision form moves on to the next
// pending review, or to the queue, and then calls `announceDecision`; the page there shows the text
// in a visible role="status" line. The message lives in this module (not in a page's state)
// because the decision page unmounts when the queue opens.
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";

let last: { text: string; at: number } | null = null;
const listeners = new Set<() => void>();

/** Show and announce `text` on the reviews page that is (or is about to be) mounted. */
export function announceDecision(text: string) {
  last = { text, at: Date.now() };
  listeners.forEach((listener) => listener());
}

// A page mounted within this window after the announcement still shows it (it raced the call).
const FRESH_MS = 3000;

export function DecisionAnnouncement() {
  const [text, setText] = useState("");
  useEffect(() => {
    let timer: number | undefined;
    const take = () => {
      if (!last || Date.now() - last.at > FRESH_MS) return;
      const next = last.text;
      window.clearTimeout(timer);
      // Filled after mount so screen readers notice the change in an existing live region.
      timer = window.setTimeout(() => setText(next), 150);
    };
    take();
    listeners.add(take);
    return () => {
      listeners.delete(take);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <p
      role="status"
      className="flex w-fit items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium empty:sr-only"
    >
      {text ? (
        <>
          <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-status-on-track" />
          {text}
        </>
      ) : null}
    </p>
  );
}
