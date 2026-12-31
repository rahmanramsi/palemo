import { useLingui } from "@lingui/react/macro";
import { TableOfContentsIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Outline, type OutlineState } from "@/features/knowledge/document/editor";

export function OutlineToggle({
  outline,
  open,
  onOpenChange,
}: {
  outline: OutlineState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  return (
    <nav
      aria-label={t`Contents`}
      className="pointer-events-none absolute start-3 top-3 z-10 flex max-h-[calc(100%-24px)] w-56 flex-col items-start gap-1"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Contents`}
        title={t`Contents`}
        aria-expanded={open}
        className="pointer-events-auto bg-background text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground pointer-coarse:size-11"
        onClick={() => onOpenChange(!open)}
      >
        <TableOfContentsIcon aria-hidden="true" />
      </Button>
      {open ? (
        <div className="pointer-events-auto min-h-0 w-full overflow-y-auto overscroll-contain rounded-lg bg-background @max-[68rem]:border @max-[68rem]:p-1 @max-[68rem]:shadow-md">
          <Outline outline={outline} />
        </div>
      ) : null}
    </nav>
  );
}
