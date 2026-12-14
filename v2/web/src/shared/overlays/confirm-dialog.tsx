// Lazy-load this module (see responsive-dialog.tsx).
import { Trans, useLingui } from "@lingui/react/macro";
import { Loader2Icon, XIcon } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the object and the outcome, e.g. "Change Rina's role to Manager?". */
  title: ReactNode;
  /** The impact, e.g. "She will see every division's KPIs." */
  description?: ReactNode;
  /** Says the result ("Reject work", "Delete division"), never "Yes"/"OK". */
  confirmLabel: ReactNode;
  /** Defaults to "Cancel" / "Batal" (W-28); keep the default for dismissing. */
  cancelLabel?: ReactNode;
  onConfirm: () => void;
  destructive?: boolean;
  /** The confirmed action is running: confirm shows a spinner and repeated clicks are ignored. */
  pending?: boolean;
  /** Error from the action (e.g. `<FormErrorAlert error={…} />`), shown above the buttons. */
  children?: ReactNode;
  /**
   * A required field in `children` (e.g. a reason): focus starts there instead of on Cancel, since
   * the action can't be confirmed without it.
   */
  initialFocus?: RefObject<HTMLElement | null>;
};

/**
 * Confirmation for irreversible or high-impact actions (UX §6.4): delete user/division, change a
 * role, reject work. Initial focus is on the safe Cancel button (APG alert dialog). Not URL-driven.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  destructive = false,
  pending = false,
  children,
  initialFocus,
}: ConfirmDialogProps) {
  const { t } = useLingui();
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        initialFocus={initialFocus ?? cancelRef}
        // One width and footer for every dialog (F-r8-014): as wide as ResponsiveDialog from sm.
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-[size=default]:sm:max-w-lg"
      >
        {/* Header X like every dialog (IA-27); focus still starts on Cancel. */}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute end-2 top-2"
          onClick={() => onOpenChange(false)}
        >
          <XIcon aria-hidden="true" />
          <span className="sr-only">{t`Close`}</span>
        </Button>
        <AlertDialogHeader className="px-8 sm:ps-0">
          <AlertDialogTitle className="font-heading text-lg font-semibold">
            {title}
          </AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel ?? <Trans>Cancel</Trans>}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            aria-disabled={pending || undefined}
            onClick={() => {
              if (!pending) onConfirm();
            }}
          >
            {pending ? (
              <Loader2Icon
                aria-hidden="true"
                data-icon="inline-start"
                className="animate-spin transition-opacity delay-300 starting:opacity-0 motion-reduce:animate-none"
              />
            ) : null}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default ConfirmDialog;
