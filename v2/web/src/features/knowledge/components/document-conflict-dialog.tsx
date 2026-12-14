// 412 on PUT /knowledge/{id}/document (lazy): someone saved the document after this editor opened.
// Choices: keep this version (upload again on the latest version), download this version as a
// file, or cancel and keep editing. Not URL-driven (it belongs to the running save).
import { Trans, useLingui } from "@lingui/react/macro";
import { DownloadIcon, Loader2Icon, XIcon } from "lucide-react";
import { useRef } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export default function DocumentConflictDialog({
  open,
  onOpenChange,
  onOverwrite,
  onDownload,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOverwrite: () => void;
  onDownload: () => void;
  pending: boolean;
}) {
  const { t } = useLingui();
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        initialFocus={cancelRef}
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
          <AlertDialogTitle className="font-heading text-lg font-semibold">
            {t`This document was changed by someone else`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>Your version is not saved yet.</Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-wrap">
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            <Trans>Cancel</Trans>
          </Button>
          <Button type="button" variant="outline" onClick={onDownload}>
            <DownloadIcon aria-hidden="true" data-icon="inline-start" />
            <Trans>Download your version</Trans>
          </Button>
          <Button
            type="button"
            aria-disabled={pending || undefined}
            onClick={() => {
              if (!pending) onOverwrite();
            }}
          >
            {pending ? (
              <Loader2Icon
                aria-hidden="true"
                data-icon="inline-start"
                className="animate-spin motion-reduce:animate-none"
              />
            ) : null}
            <Trans>Save your version</Trans>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
