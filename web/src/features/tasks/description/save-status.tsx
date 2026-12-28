import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { problemMessage } from "@/api/problem-messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { AutosaveState } from "@/features/tasks/description/autosave";
import { TextConflictNotice } from "@/features/tasks/inline/text-conflict-notice";
import { DESCRIPTION_MAX } from "@/features/tasks/schemas";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";

const counterFrom = DESCRIPTION_MAX * 0.8;

export function SaveStatus({ state }: { state: AutosaveState }) {
  const { t } = useLingui();
  const text = {
    idle: null,
    pending: null,
    saving: t`Saving…`,
    saved: t`Saved`,
    error: t`Not saved`,
    conflict: t`Not saved`,
    too_long: t`Not saved`,
  }[state.status];
  const failed =
    state.status === "error" || state.status === "conflict" || state.status === "too_long";
  return (
    <span className="ms-auto flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
      {state.length > counterFrom ? (
        <span
          className={
            state.status === "too_long"
              ? "font-numeric text-destructive tabular-nums"
              : "font-numeric tabular-nums"
          }
        >
          {state.length}/{DESCRIPTION_MAX}
        </span>
      ) : null}
      <span
        role="status"
        data-description-save={state.status}
        className={failed ? "text-destructive" : undefined}
      >
        {text}
      </span>
    </span>
  );
}

export function SaveProblem({
  state,
  onRetry,
  onKeepMine,
  onTakeTheirs,
}: {
  state: AutosaveState;
  onRetry: () => void;
  onKeepMine: () => void;
  onTakeTheirs: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  if (state.status === "conflict" && state.theirs) {
    return (
      <div className="mt-3 grid min-w-0 gap-2">
        <TextConflictNotice>
          {state.theirs.text ? (
            <LazySafeMarkdown fallbackLines={2} className="text-sm/6 md:text-sm/6">
              {state.theirs.text}
            </LazySafeMarkdown>
          ) : (
            t`No description`
          )}
        </TextConflictNotice>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className="pointer-coarse:h-11" onClick={onKeepMine}>
            {t`Keep my text`}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={onTakeTheirs}
          >
            {t`Use their text`}
          </Button>
        </div>
      </div>
    );
  }
  if (state.status !== "error") return null;
  return (
    <Alert variant="destructive" className="mt-3" data-description-error="">
      <AlertTitle>{t`Description not saved`}</AlertTitle>
      <AlertDescription>{i18n._(problemMessage(state.error))}</AlertDescription>
      <div className="mt-1 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-foreground pointer-coarse:h-11"
          onClick={onRetry}
        >
          {t`Try again`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-foreground pointer-coarse:h-11"
          onClick={onTakeTheirs}
        >
          {t`Discard my changes`}
        </Button>
      </div>
    </Alert>
  );
}
