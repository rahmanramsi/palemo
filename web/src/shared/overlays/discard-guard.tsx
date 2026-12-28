import { Trans, useLingui } from "@lingui/react/macro";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";

import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { consumeDiscardGuardBypass } from "@/shared/overlays/use-overlay-param";

type GuardedLocation = { pathname: string; search: unknown };

export function DiscardChangesGuard({
  dirty,
  allowSamePath = false,
  allows,
  cancel,
}: {
  dirty: boolean;
  allowSamePath?: boolean;
  allows?: (current: GuardedLocation, next: GuardedLocation) => boolean;
  cancel?: DiscardCancelRequest;
}) {
  const { t } = useLingui();
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      (allowSamePath && current.pathname === next.pathname) || allows?.(current, next)
        ? false
        : !consumeDiscardGuardBypass(),
    disabled: !dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const blocked = blocker.status === "blocked";
  const asking = cancel?.requested === true && !blocked;
  const discard = () => (asking ? cancel.onDiscard() : blocker.proceed?.());

  return (
    <ConfirmDialog
      open={blocked || asking}
      onOpenChange={(open) => {
        if (open) return;
        if (blocker.status === "blocked") blocker.reset();
        else if (asking) cancel.onKeep();
      }}
      title={t`Discard changes?`}
      description={<Trans>Unsaved changes will be lost</Trans>}
      confirmLabel={<Trans>Discard changes</Trans>}
      destructive
      onConfirm={discard}
    />
  );
}

export interface DiscardCancelRequest {
  requested: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}

export function useDiscardOnCancel(dirty: boolean, discard: () => void) {
  const [requested, setRequested] = useState(false);
  return {
    onCancel: () => (dirty ? setRequested(true) : discard()),
    cancel: {
      requested,
      onKeep: () => setRequested(false),
      onDiscard: () => {
        setRequested(false);
        discard();
      },
    } satisfies DiscardCancelRequest,
  };
}
