import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function RemovableChip({
  text,
  title,
  removeLabel,
  onRemove,
}: {
  text: string;
  title?: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex h-9 max-w-full min-w-0 items-center rounded-lg border bg-card ps-3 text-sm pointer-coarse:h-11">
      <span className="truncate" title={title}>
        {text}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={removeLabel}
        className="mx-0.5 text-muted-foreground pointer-coarse:size-10"
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </span>
  );
}
