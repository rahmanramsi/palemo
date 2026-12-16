import { useLingui } from "@lingui/react/macro";
import { DownloadIcon, Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";

import type { StoredFile } from "@/api/generated/model/storedFile";
import { buttonVariants, Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import { FileTypeIcon, useFileSize } from "@/shared/uploads/upload-parts";

function inlineUrl(fileUrl: string): string {
  return `${fileUrl}${fileUrl.includes("?") ? "&" : "?"}inline=true`;
}

function ImagePreviewDialog({
  open,
  onOpenChange,
  name,
  src,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  src: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader className="pe-10">
          <DialogTitle className="truncate" title={name}>
            {name}
          </DialogTitle>
        </DialogHeader>
        {open ? (
          <img
            src={src}
            alt={name}
            className="max-h-[70dvh] w-full rounded-lg bg-muted object-contain"
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function StoredFileRow({
  file,
  fileUrl,
  meta,
  onDelete,
  deleteLabel,
}: {
  file: StoredFile;
  fileUrl: string;
  meta?: ReactNode;
  onDelete?: (() => void) | undefined;
  deleteLabel?: string;
}) {
  const { t } = useLingui();
  const size = useFileSize();
  const [previewing, setPreviewing] = useState(false);
  const name = file.name;
  const ready = file.status === "available";
  const preview = ready && file.previewable;
  return (
    <div className="flex min-w-0 items-center gap-3 py-2" data-file-status={file.status}>
      {preview ? (
        <button
          type="button"
          className="size-10 shrink-0 overflow-hidden rounded-lg border bg-muted outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={t`Preview ${name}`}
          onClick={() => setPreviewing(true)}
        >
          <img
            src={inlineUrl(fileUrl)}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        </button>
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted text-muted-foreground">
          <FileTypeIcon mediaType={file.media_type} className="size-5" />
        </span>
      )}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium" title={name}>
          {name}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span className="font-numeric tabular-nums">{size(file.size_bytes)}</span>
          {meta}
        </span>
      </div>
      {ready ? (
        <a
          href={fileUrl}
          download={name}
          aria-label={t`Download ${name}`}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "shrink-0 pointer-coarse:size-11",
          )}
        >
          <DownloadIcon aria-hidden="true" />
        </a>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">{t`Scanning`}</span>
      )}
      {onDelete ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground pointer-coarse:size-11"
          aria-label={deleteLabel ?? t`Delete ${name}`}
          onClick={onDelete}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      ) : null}
      {preview ? (
        <ImagePreviewDialog
          open={previewing}
          onOpenChange={setPreviewing}
          name={name}
          src={inlineUrl(fileUrl)}
        />
      ) : null}
    </div>
  );
}
