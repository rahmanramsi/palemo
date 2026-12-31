import { useLingui } from "@lingui/react/macro";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

const lineClasses = { 3: "line-clamp-3", 4: "line-clamp-4" } as const;

export function ClampedText({
  lines,
  className,
  children,
}: {
  lines: keyof typeof lineClasses;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || expanded) return;
    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const contentSwap = new MutationObserver(measure);
    contentSwap.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      contentSwap.disconnect();
    };
  }, [children, expanded]);
  const text =
    typeof children === "string" && !expanded ? children.replace(/\n\s*\n/g, "\n") : children;
  return (
    <div className={cn("grid min-w-0 grid-cols-1 justify-items-start", className)}>
      <div
        ref={ref}
        id={id}
        dir={typeof children === "string" ? "auto" : undefined}
        className={cn(
          "max-w-full min-w-0 [overflow-wrap:anywhere]",
          typeof children === "string" && "max-w-[65ch] whitespace-pre-line",
          !expanded && lineClasses[lines],
        )}
      >
        {text}
      </div>
      {clamped || expanded ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          aria-controls={id}
          className="-ms-2.5 text-muted-foreground aria-expanded:bg-transparent pointer-coarse:h-11"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t`Show less` : t`Show more`}
        </Button>
      ) : null}
    </div>
  );
}
