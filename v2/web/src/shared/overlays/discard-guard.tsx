import { Trans, useLingui } from "@lingui/react/macro";
import { useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { consumeDiscardGuardBypass } from "@/shared/overlays/use-overlay-param";

export function DiscardChangesGuard({
  dirty,
  allowSamePath = false,
  cancel,
}: {
  dirty: boolean;
  allowSamePath?: boolean;
  cancel?: DiscardCancelRequest;
}) {
  const { t } = useLingui();
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      allowSamePath && current.pathname === next.pathname ? false : !consumeDiscardGuardBypass(),
    disabled: !dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const blocked = blocker.status === "blocked";
  const asking = cancel?.requested === true && !blocked;
  const keepEditing = () => (asking ? cancel.onKeep() : blocker.reset?.());
  const discard = () => (asking ? cancel.onDiscard() : blocker.proceed?.());

  return (
    <AlertDialog
      open={blocked || asking}
      onOpenChange={(open) => {
        if (open) return;
        if (blocker.status === "blocked") blocker.reset();
        else if (asking) cancel.onKeep();
      }}
    >
      <AlertDialogContent initialFocus={keepEditingRef}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t`Discard changes?`}</AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>Unsaved changes will be lost.</Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button ref={keepEditingRef} type="button" variant="outline" onClick={keepEditing}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="button" variant="destructive" onClick={discard}>
            <Trans>Discard changes</Trans>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
