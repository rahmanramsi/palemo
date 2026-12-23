import { Suspense, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const EvidenceKnowledgePopup = lazyWithRetry(
  () => import("@/features/objectives/components/evidence-knowledge-popup"),
);

export function EvidenceKnowledgeButton({
  divisionId,
  excludeIds,
  onPick,
  children,
}: {
  divisionId: string;
  excludeIds: readonly string[];
  onPick: (knowledgeId: string, title: string) => Promise<void>;
  children: ReactNode;
}) {
  const phone = useIsMobile();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    if (phone) requestAnimationFrame(() => buttonRef.current?.focus());
  };
  const button = (
    <Button
      ref={buttonRef}
      type="button"
      variant="outline"
      size="sm"
      className="pointer-coarse:h-11"
    />
  );
  const popup = (
    <EvidenceKnowledgePopup
      divisionId={divisionId}
      excludeIds={excludeIds}
      onPick={onPick}
      onClose={close}
    />
  );

  if (phone) {
    return (
      <>
        <Button
          ref={buttonRef}
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          {children}
        </Button>
        {open ? <Suspense fallback={null}>{popup}</Suspense> : null}
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={button}>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <Suspense fallback={<div className="h-8" aria-hidden="true" />}>{popup}</Suspense>
      </PopoverContent>
    </Popover>
  );
}
