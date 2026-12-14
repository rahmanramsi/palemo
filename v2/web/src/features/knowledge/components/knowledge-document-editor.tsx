// The "Document" field of knowledge new/edit: label + Wordcraft frame, and the upload hook with the
// 412 conflict dialog. Route chunks only (never imported by the list or detail page).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { FileDownIcon } from "lucide-react";
import { Suspense, useState, type ReactNode, type RefObject } from "react";

import { isConflictError, isProblem } from "@/api/client";
import { getGetKnowledgeQueryKey } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  WordcraftEditor,
  type SavedFile,
  type WordcraftHandle,
  type WordcraftSource,
} from "@/features/knowledge/components/wordcraft-editor";
import { documentFileName, usePutKnowledgeDocument } from "@/features/knowledge/document";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";
import { HelpPopover } from "@/shared/display/help-popover";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { saveBlob } from "@/shared/lib/download";

const DocumentConflictDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/document-conflict-dialog"),
);

type Pending = {
  id: string;
  file: SavedFile;
  resolve: (item: KnowledgeDetail | null) => void;
  reject: (error: unknown) => void;
};

/**
 * `upload(id, file)`: PUT with the newest cached version. 412/428 opens the conflict dialog and
 * resolves with the saved item, or `null` when the user cancels. Other errors are thrown.
 */
export function useDocumentUpload(options?: {
  /** Where focus goes when the conflict dialog closes (e.g. the form's save button). */
  returnFocus?: () => HTMLElement | null | undefined;
}) {
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const put = usePutKnowledgeDocument();
  const [pending, setPending] = useState<Pending | null>(null);
  const [overwriting, setOverwriting] = useState(false);
  // The dialog unmounts with `pending`; focus would drop to <body> (WCAG 2.4.3).
  const restoreFocus = () =>
    requestAnimationFrame(() => options?.returnFocus?.()?.focus({ preventScroll: false }));

  const latestVersion = (id: string) =>
    queryClient.getQueryData<KnowledgeDetail>(getGetKnowledgeQueryKey(id))?.version;

  const upload = async (id: string, file: SavedFile, version?: number) => {
    const current = latestVersion(id) ?? version;
    if (current === undefined) throw new Error("unknown version");
    try {
      return await put({ id, version: current }, file.bytes);
    } catch (error) {
      if (!isConflictError(error) && !isProblem(error, "precondition_required", 428)) throw error;
      return new Promise<KnowledgeDetail | null>((resolve, reject) => {
        setPending({ id, file, resolve, reject });
      });
    }
  };

  const dialog: ReactNode = pending ? (
    <Suspense fallback={null}>
      <DocumentConflictDialog
        open
        pending={overwriting}
        onOpenChange={(open) => {
          if (open || overwriting) return;
          pending.resolve(null);
          setPending(null);
          restoreFocus();
        }}
        onDownload={() => saveBlob(pending.file.bytes, pending.file.name)}
        onOverwrite={() => {
          setOverwriting(true);
          fetchLatestKnowledge(queryClient, pending.id)
            .then((latest) => put(latest, pending.file.bytes))
            .then((item) => {
              pending.resolve(item);
              setPending(null);
              restoreFocus();
            })
            .catch((e: unknown) => {
              toast.add({ type: "error", title: i18n._(problemMessage(e)) });
            })
            .finally(() => setOverwriting(false));
        }}
      />
    </Suspense>
  ) : null;

  return { upload, dialog, busy: pending !== null || overwriting };
}

export function KnowledgeDocumentField({
  source,
  author,
  title,
  onSave,
  onDirtyChange,
  handleRef,
}: {
  source: WordcraftSource | null;
  author: string;
  /** For the exported file name. */
  title: string;
  onSave: (file: SavedFile) => void;
  onDirtyChange: (dirty: boolean) => void;
  handleRef: RefObject<WordcraftHandle | null>;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const [exporting, setExporting] = useState(false);
  const exportPdf = () => {
    if (exporting || !handleRef.current) return;
    setExporting(true);
    handleRef.current
      .exportPdf(documentFileName(title, "pdf"))
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }))
      .finally(() => setExporting(false));
  };
  return (
    <div className="grid gap-2" data-slot="knowledge-document">
      <div className="flex min-h-9 flex-wrap items-center gap-1">
        <span id="knowledge-document-label" className="text-sm font-medium">
          {t`Document`}
        </span>
        <HelpPopover label={t`Document`}>
          {t`Word document (.docx). Ctrl+S or Save in the editor saves it. Esc then Tab leaves the editor. Screen readers: use the reading view on the knowledge page.`}
        </HelpPopover>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ms-auto pointer-coarse:h-11"
          aria-disabled={exporting || undefined}
          onClick={exportPdf}
        >
          <FileDownIcon aria-hidden="true" data-icon="inline-start" />
          {t`Export PDF`}
        </Button>
      </div>
      <WordcraftEditor
        source={source}
        author={author}
        onSave={onSave}
        onDirtyChange={onDirtyChange}
        handleRef={handleRef}
      />
    </div>
  );
}
