import { Trans, useLingui } from "@lingui/react/macro";
import { Loader2Icon, XIcon } from "lucide-react";
import { useRef, type ComponentProps, type ReactNode, type RefObject } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

type AlertDialogContentProps = ComponentProps<typeof AlertDialogContent>;

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  onConfirm: () => void;
  destructive?: boolean;
  pending?: boolean;
  secondaryAction?: ReactNode;
  children?: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
  finalFocus?: AlertDialogContentProps["finalFocus"];
};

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
  secondaryAction,
  children,
  initialFocus,
  finalFocus,
}: ConfirmDialogProps) {
  const { t } = useLingui();
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        initialFocus={initialFocus ?? cancelRef}
        {...(finalFocus !== undefined ? { finalFocus } : {})}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-[size=default]:sm:max-w-lg"
      >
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
          <AlertDialogTitle className="font-heading text-base font-semibold">
            {title}
          </AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="flex-wrap">
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel ?? <Trans>Cancel</Trans>}
          </Button>
          {secondaryAction}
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
