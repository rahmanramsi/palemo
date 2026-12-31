import { useLingui } from "@lingui/react/macro";
import { RotateCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SaveState } from "@/features/knowledge/document/use-document-session";
import type { DocumentTitle } from "@/features/knowledge/document/use-title";
import { cn } from "@/shared/lib/utils";

export type SaveStatus = "idle" | "saving" | "saved" | "failed";

export function saveStatusOf(state: SaveState, title: DocumentTitle["state"]): SaveStatus {
  if (state.kind === "failed" || title === "failed") return "failed";
  if (state.kind === "pending" || state.kind === "saving" || title === "pending") return "saving";
  return state.kind;
}

export function NotSaved({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const { t } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={t`Not saved, try again`}
      className={cn(
        "px-2 text-[0.8125rem] text-destructive hover:text-destructive pointer-coarse:h-11",
        className,
      )}
      onClick={onRetry}
    >
      {t`Not saved`}
      <RotateCwIcon aria-hidden="true" data-icon="inline-end" />
    </Button>
  );
}

export function SaveAnnouncer({ status }: { status: SaveStatus }) {
  const { t } = useLingui();
  return (
    <span role="status" className="sr-only">
      {status === "saved" ? t`Saved` : status === "failed" ? t`Not saved` : ""}
    </span>
  );
}
