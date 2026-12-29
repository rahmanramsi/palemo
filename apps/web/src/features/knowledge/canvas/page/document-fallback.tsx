import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { isApiError } from "@/api/client";
import type { KnowledgeReading } from "@/api/generated/model/knowledgeReading";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import ReadingFallback from "@/features/knowledge/components/reading-fallback";
import { EditorNotInstalledError } from "@/features/knowledge/canvas/editor-library";

export default function DocumentFallback({
  failure,
  reading,
  onRetry,
  onDownload,
}: {
  failure: unknown;
  reading: KnowledgeReading | null;
  onRetry: () => void;
  onDownload: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const missing = failure instanceof EditorNotInstalledError;
  return (
    <div className="flex h-full min-h-0 flex-col" data-slot="document-fallback">
      <div
        role="status"
        className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-3 py-2 text-sm"
      >
        <span className="font-medium">
          {missing
            ? t`Document editor not installed`
            : isApiError(failure)
              ? i18n._(problemMessage(failure))
              : t`Document editor couldn’t be opened`}
        </span>
        <span className="ms-auto flex gap-2">
          {missing ? null : (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              {t`Retry`}
            </Button>
          )}
          {onDownload ? (
            <Button type="button" variant="outline" size="sm" onClick={onDownload}>
              {t`Download DOCX`}
            </Button>
          ) : null}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        {reading ? (
          <ReadingFallback reading={reading} onDownload={onDownload ?? (() => {})} />
        ) : null}
      </div>
    </div>
  );
}
